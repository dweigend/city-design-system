import type { InputSchema } from '$lib/core/params';
import type { View } from '$lib/scene/stage';
import type { Diagnostic } from '$lib/ui/code-editor';
import { defaults } from '../../config/inspector';
import type { DemoFrame, DemoResult, DemoRun } from './demo-wire';
import { normalizeInput } from './input';
import type { CodeResult, Frame, Input, Preset } from './types';

type Evaluate = (source: string, input: Input, signal: AbortSignal) => Promise<CodeResult>;
type Production = { revision: number } & (
	{ kind: 'preset' | 'model'; preset: Preset } | { kind: 'request' }
);
type ModulePreset = Preset & { inputs: InputSchema };
type Run = (
	job: DemoRun,
	signal: AbortSignal,
	preview: (frame: DemoFrame) => void
) => Promise<DemoResult>;
type Produce = (input: Input, signal: AbortSignal, job: Production) => Frame | Promise<Frame>;

export type SessionOptions = Readonly<{
	schema: InputSchema;
	initialFrame: Frame;
	initialPreset?: string;
	initialView: View;
}> &
	(
		| { presets: readonly Preset[]; produce: Produce; evaluate?: Evaluate; run?: never }
		| {
				presets: readonly ModulePreset[];
				run: Run;
				initialValues?: Input;
				produce?: never;
				evaluate?: never;
		  }
	);

type Snapshot = Readonly<{
	preset: Preset;
	source: string;
	input: Input;
	inputs: InputSchema;
	frame: Frame;
	view: View;
	revision: number;
	codeOpen: boolean;
	modified: boolean;
	canReset: boolean;
	pending: boolean;
	diagnostics: readonly Diagnostic[];
}>;

type Edited = { kind: 'frame'; source: string } | { kind: 'request' };
type Job = {
	controller: AbortController;
	viewRevision: number;
	kind: 'source' | 'model' | 'preset';
};

export function toStage({ frame, view }: Pick<Snapshot, 'frame' | 'view'>) {
	return { drawables: frame.drawables, view };
}

export function createSession(options: SessionOptions, publish?: (snapshot: Snapshot) => void) {
	const { schema, presets, produce, run, initialFrame, initialView } = options;
	const findPreset = (id: string) => {
		const preset = presets.find((preset) => preset.id === id);
		if (!preset) throw new RangeError(`Unknown preset "${id}"`);
		return preset;
	};
	const initial =
		options.initialPreset === undefined ? presets[0] : findPreset(options.initialPreset);
	if (!initial) throw new Error('An inspector session needs a preset');
	let values: Input = run ? (options.initialValues ?? {}) : {};
	let sourceAccepted: string | undefined;
	let presetInput = normalizeInput(schema, initial.input);
	const differsFromPreset = (input: Input) =>
		Object.entries(presetInput).some(([key, value]) => !Object.is(input[key], value));
	const initialInput = normalizeInput(schema, initialFrame.input, true);
	let snapshot: Snapshot = {
		preset: initial,
		source: initial.source,
		input: initialInput,
		inputs: schema,
		frame: initialFrame,
		view: initialFrame.view ?? initial.view ?? initialView,
		revision: 0,
		codeOpen: false,
		modified: false,
		canReset: differsFromPreset(initialInput),
		pending: false,
		diagnostics: []
	};
	let acceptedFrame = snapshot.frame;
	let presentationValues: Input = {};
	let active: Job | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let viewRevision = 0;
	let presetViewRevision: number | undefined;
	let closed = false;
	let resumeSource = false;
	let edited: Edited | undefined;
	const listeners = new Set<() => void>();

	function update(patch: Partial<Snapshot>) {
		if (closed) return;
		const next = { ...snapshot, ...patch };
		const canReset = next.source !== next.preset.source || differsFromPreset(next.input);
		snapshot = { ...next, modified: canReset && next.modified, canReset };
		const subscribers = [...listeners];
		publish?.(snapshot);
		for (const listener of subscribers) {
			if (listeners.has(listener)) listener();
		}
	}

	function cancel() {
		clearTimeout(timer);
		timer = undefined;
		active?.controller.abort();
		active = undefined;
	}

	function begin(
		kind: Job['kind'],
		patch: Partial<Snapshot>,
		diagnostics = [] as Snapshot['diagnostics']
	) {
		cancel();
		const job = { controller: new AbortController(), viewRevision, kind };
		active = job;
		update({ ...patch, revision: snapshot.revision + 1, pending: true, diagnostics });
		return job;
	}

	function current(job: Job) {
		return active === job && !closed;
	}

	function accept(job: Job, frame: Frame, patch: Partial<Snapshot>) {
		if (!current(job)) return;
		acceptedFrame = frame;
		active = undefined;
		update({ ...patch, frame, pending: false });
	}

	function acceptProduced(job: Job, frame: Frame, nextEdited?: Edited) {
		if (!current(job)) return;
		const input = normalizeInput(schema, frame.input, true);
		if (nextEdited) edited = nextEdited;
		const view = job.viewRevision === viewRevision ? (frame.view ?? snapshot.view) : snapshot.view;
		accept(job, frame, { input, view });
	}

	function fail(job: Job, diagnostic: Diagnostic) {
		if (!current(job)) return;
		active = undefined;
		update({ frame: acceptedFrame, pending: false, diagnostics: [diagnostic] });
	}

	function report(job: Job, error: unknown) {
		fail(job, {
			message: error instanceof Error ? error.message : 'Could not generate the preset'
		});
	}

	async function generate(
		job: Job,
		input: Input,
		origin: 'inspector' | 'edited request' = 'inspector'
	) {
		try {
			const { revision, preset } = snapshot;
			const request = origin === 'edited request' || edited?.kind === 'request';
			const production: Production = request
				? { revision, kind: 'request' }
				: { revision, kind: job.kind === 'preset' ? 'preset' : 'model', preset };
			if (!produce) throw new Error('Inspector session has no production function');
			const frame = await produce(input, job.controller.signal, production);
			acceptProduced(job, frame, request ? { kind: 'request' } : undefined);
		} catch (error) {
			report(job, error);
		}
	}

	async function evaluate(job: Job, source: string, input: Input) {
		try {
			const signal = job.controller.signal;
			const result = options.evaluate
				? await options.evaluate(source, input, signal)
				: await import('./code-client').then(({ runCode }) =>
						current(job) ? runCode({ source, input, schema }, signal) : undefined
					);
			if (!result || !current(job)) return;
			if (!result.ok) fail(job, result.diagnostic);
			else if (result.output.kind === 'request') {
				await generate(job, normalizeInput(schema, result.output.input), 'edited request');
			} else {
				acceptProduced(job, result.output, { kind: 'frame', source });
			}
		} catch (error) {
			report(job, error);
		}
	}

	async function draw(job: Job, source?: string) {
		if (!run) return;
		const { revision, preset, inputs } = snapshot;
		const inputKinds = Object.fromEntries(
			Object.entries(inputs).map(([key, field]) => [key, field.kind ?? 'number'])
		);
		try {
			const result = await run(
				{ revision, preset: preset.id, source, values, inputKinds },
				job.controller.signal,
				(frame) => {
					if (current(job) && (source === undefined || source === sourceAccepted))
						update({ frame });
				}
			);
			if (!current(job)) return;
			if (!result.ok) return fail(job, result.diagnostic);
			const { frame, inputs: nextInputs } = result;
			values = Object.fromEntries(
				Object.entries(values).filter(
					([key]) =>
						Object.hasOwn(nextInputs, key) && (nextInputs[key].kind ?? 'number') === inputKinds[key]
				)
			);
			sourceAccepted = source;
			const maySetView = presetViewRevision === viewRevision;
			presetViewRevision = undefined;
			accept(job, frame, {
				inputs: nextInputs,
				input: { ...frame.input, ...presentationValues },
				view: maySetView ? (frame.view ?? initialView) : snapshot.view
			});
		} catch (error) {
			report(job, error);
		}
	}

	function selectPreset(id: string, overrides?: Input) {
		if (closed) return;
		const preset = findPreset(id);
		const inputs = 'inputs' in preset ? (preset as ModulePreset).inputs : schema;
		values = Object.fromEntries(
			Object.entries(overrides ?? {}).filter(([key]) => Object.hasOwn(inputs, key))
		);
		const input = normalizeInput(inputs, { ...preset.input, ...values });
		sourceAccepted = undefined;
		presentationValues = {};
		presetInput = normalizeInput(inputs, preset.input);
		resumeSource = false;
		edited = undefined;
		const job = begin('preset', {
			preset,
			inputs,
			input,
			source: preset.source,
			modified: false,
			view: overrides ? snapshot.view : (preset.view ?? initialView)
		});
		if (run) {
			presetViewRevision = overrides ? undefined : viewRevision;
			void draw(job);
		} else void generate(job, input);
	}

	function setInput(input: Input) {
		if (closed) return;
		if (active?.kind === 'source') resumeSource = true;
		const normalized = normalizeInput(snapshot.inputs, input);
		if (run) {
			const changes = Object.entries(normalized).filter(
				([key, value]) => !Object.is(snapshot.input[key], value)
			);
			values = { ...values, ...Object.fromEntries(changes) };
		}
		const diagnostics = run ? snapshot.diagnostics : [];
		const job = begin('model', { input: normalized, modified: true }, diagnostics);
		if (run) void draw(job, sourceAccepted);
		else if (edited?.kind === 'frame') void evaluate(job, edited.source, normalized);
		else void generate(job, normalized);
	}

	function drawSource(job: Job, source: string, input: Input) {
		if (run) void draw(job, source === snapshot.preset.source ? undefined : source);
		else void evaluate(job, source, input);
	}

	return {
		get snapshot() {
			return snapshot;
		},
		/** Notifies after each snapshot publish and returns a function that unsubscribes. */
		subscribe(this: void, listener: () => void) {
			if (!closed) listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		presets,
		start() {
			if (closed || !run || snapshot.revision !== 0) return;
			if (initialFrame.view === undefined) presetViewRevision = viewRevision;
			void draw(begin('preset', {}));
		},
		setCodeOpen(codeOpen: boolean) {
			if (closed || codeOpen === snapshot.codeOpen) return;
			// Hiding the editor leaves its current job running. Retry only a draft
			// superseded by an explicit inspector edit.
			if (codeOpen && resumeSource) {
				resumeSource = false;
				const { source, input } = snapshot;
				const job = begin('source', { codeOpen });
				drawSource(job, source, input);
			} else update({ codeOpen });
		},
		editSource(source: string) {
			if (closed || !snapshot.codeOpen || source === snapshot.source) return;
			resumeSource = false;
			const { input } = snapshot;
			presentationValues = {};
			const job = begin('source', { source, modified: false });
			timer = setTimeout(() => {
				timer = undefined;
				drawSource(job, source, input);
			}, defaults.codeDebounceMs);
		},
		setInput,
		/** Updates a shipped presentation control without regenerating geometry. */
		setPresentationInput(key: string, value: Input[string]) {
			if (
				!run ||
				closed ||
				snapshot.source !== snapshot.preset.source ||
				!Object.hasOwn(snapshot.inputs, key)
			)
				return;
			const input = normalizeInput(snapshot.inputs, { ...snapshot.input, [key]: value });
			if (Object.is(input[key], snapshot.input[key])) return;
			values = { ...values, [key]: input[key] };
			presentationValues = { ...presentationValues, [key]: input[key] };
			update({ input, modified: true });
		},
		setView(view: View) {
			if (closed || snapshot.view === view) return;
			viewRevision++;
			update({ view });
		},
		selectPreset,
		reset() {
			selectPreset(snapshot.preset.id);
		},
		close() {
			cancel();
			closed = true;
			listeners.clear();
		}
	};
}
