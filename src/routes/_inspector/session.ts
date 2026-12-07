import type { InputSchema } from '$lib/core/params';
import type { View } from '$lib/scene/stage';
import type { Diagnostic } from '$lib/ui/code-editor';
import { defaults } from '../../config/inspector';
import type { DemoFrame, DemoResult, DemoRun } from './demo-wire';
import { kindOf, normalizeInput, readKinds } from './readers';
import type { CodeResult, Frame, Input, Preset, PresetOutput } from './types';
type Generation = { kind: 'preset' | 'model'; preset: Preset } | { kind: 'request' };
type Production = Generation & { revision: number };
type ModulePreset = Preset & { inputs: InputSchema };
type Produce = (input: Input, signal: AbortSignal, job: Production) => Frame | Promise<Frame>;
type Evaluate = (source: string, input: Input, signal: AbortSignal) => Promise<CodeResult>;
type Preview = (frame: DemoFrame) => void;
type Run = (job: DemoRun, signal: AbortSignal, preview: Preview) => Promise<DemoResult>;
type Local = { presets: readonly Preset[]; produce: Produce; evaluate?: Evaluate; run?: never };
type WorkerRun = { presets: readonly ModulePreset[]; run: Run; initialValues?: Input };
type Initial = { schema: InputSchema; initialFrame: Frame; initialView: View };
export type SessionOptions = Readonly<Initial & { initialPreset?: string }> &
	(Local | (WorkerRun & { produce?: never; evaluate?: never }));
const idle = { revision: 0, codeOpen: false, modified: false, canReset: false, pending: false };
type Snapshot = Readonly<ReturnType<typeof initialSnapshot>>;
function initialSnapshot(preset: Preset, initial: Initial) {
	const { initialFrame: frame, initialView, schema: inputs } = initial;
	const { source } = preset;
	const input = normalizeInput(inputs, frame.input, true);
	const view = frame.view ?? preset.view ?? initialView;
	const diagnostics: readonly Diagnostic[] = [];
	return { ...idle, preset, source, input, inputs, frame, view, diagnostics };
}
// A string is an accepted frame source; true means the source returned a generation request.
type Edited = string | true;
type JobKind = 'source' | 'model' | 'preset';
type Job = { controller: AbortController; viewRevision: number; kind: JobKind };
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
	const base = initialSnapshot(initial, options);
	let snapshot: Snapshot = { ...base, canReset: differsFromPreset(base.input) };
	let acceptedFrame = initialFrame;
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
		for (const listener of subscribers) if (listeners.has(listener)) listener();
	}
	function cancel() {
		clearTimeout(timer);
		active?.controller.abort();
		active = undefined;
	}
	function begin(kind: JobKind, patch: Partial<Snapshot>) {
		cancel();
		const job = { controller: new AbortController(), viewRevision, kind };
		active = job;
		const diagnostics = run && kind === 'model' ? snapshot.diagnostics : [];
		update({ ...patch, revision: snapshot.revision + 1, pending: true, diagnostics });
		return job;
	}
	const current = (job: Job) => active === job && !closed;
	function settle(frame: Frame, patch: Partial<Snapshot>) {
		acceptedFrame = frame;
		active = undefined;
		update({ ...patch, frame, pending: false });
	}
	function fail(job: Job, diagnostic: Diagnostic) {
		if (current(job)) settle(acceptedFrame, { diagnostics: [diagnostic] });
	}
	function readOutput(job: Job, source: string, input: Input) {
		const signal = job.controller.signal;
		if (options.evaluate) return options.evaluate(source, input, signal);
		const evaluation = { source, input, schema };
		return import('./code-client').then(({ runCode }) =>
			current(job) ? runCode(evaluation, signal) : undefined
		);
	}
	async function produceFrame(job: Job, input: Input, source?: string) {
		let output: PresetOutput | undefined;
		if (source !== undefined) {
			const result = await readOutput(job, source, input);
			if (!result || !current(job)) return;
			if (!result.ok) return fail(job, result.diagnostic);
			output = result.output;
		}
		const request = output?.kind === 'request' || (!output && edited === true);
		let frame: Frame;
		if (output?.kind === 'frame') frame = output;
		else {
			if (!produce) throw new Error('Inspector session has no production function');
			const { revision, preset } = snapshot;
			const kind = job.kind === 'preset' ? 'preset' : 'model';
			const production: Production = request
				? { revision, kind: 'request' }
				: { revision, kind, preset };
			const values = output ? normalizeInput(schema, output.input) : input;
			frame = await produce(values, job.controller.signal, production);
		}
		if (!current(job)) return;
		const resolved = normalizeInput(schema, frame.input, true);
		if (request || source !== undefined) edited = request ? true : source;
		const view = job.viewRevision === viewRevision ? (frame.view ?? snapshot.view) : snapshot.view;
		settle(frame, { input: resolved, view });
	}
	async function draw(job: Job, source?: string) {
		if (!run) return;
		const { revision, preset, inputs } = snapshot;
		const inputKinds = readKinds(inputs);
		const request = { revision, preset: preset.id, source, values, inputKinds };
		const preview = (frame: DemoFrame) => {
			if (current(job) && (source === undefined || source === sourceAccepted)) update({ frame });
		};
		const result = await run(request, job.controller.signal, preview);
		if (!current(job)) return;
		if (!result.ok) return fail(job, result.diagnostic);
		const { frame, inputs: nextInputs } = result;
		values = keepValues(
			values,
			(key) => Object.hasOwn(nextInputs, key) && kindOf(nextInputs[key]) === inputKinds[key]
		);
		sourceAccepted = source;
		const view = presetViewRevision === viewRevision ? (frame.view ?? initialView) : snapshot.view;
		presetViewRevision = undefined;
		const input = { ...frame.input, ...presentationValues };
		settle(frame, { inputs: nextInputs, input, view });
	}
	function submit(job: Job, source?: string, input = snapshot.input) {
		const pending = run
			? draw(job, source === snapshot.preset.source ? undefined : source)
			: produceFrame(job, input, source);
		void pending.catch((error: unknown) => {
			const message = error instanceof Error ? error.message : 'Could not generate the preset';
			fail(job, { message });
		});
	}
	function selectPreset(id: string, overrides?: Input) {
		if (closed) return;
		const preset = findPreset(id);
		const inputs = 'inputs' in preset ? (preset as ModulePreset).inputs : schema;
		values = keepValues(overrides ?? {}, (key) => Object.hasOwn(inputs, key));
		const input = normalizeInput(inputs, { ...preset.input, ...values });
		sourceAccepted = undefined;
		presentationValues = {};
		presetInput = normalizeInput(inputs, preset.input);
		resumeSource = false;
		edited = undefined;
		const view = overrides ? snapshot.view : (preset.view ?? initialView);
		const source = preset.source;
		const job = begin('preset', { preset, inputs, input, source, modified: false, view });
		if (run) presetViewRevision = overrides ? undefined : viewRevision;
		submit(job);
	}
	function setInput(input: Input) {
		if (closed) return;
		if (active?.kind === 'source') resumeSource = true;
		const normalized = normalizeInput(snapshot.inputs, input);
		const changed = (key: string) => !Object.is(snapshot.input[key], normalized[key]);
		if (run) values = { ...values, ...keepValues(normalized, changed) };
		const job = begin('model', { input: normalized, modified: true });
		const source = run ? sourceAccepted : typeof edited === 'string' ? edited : undefined;
		submit(job, source, normalized);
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
			submit(begin('preset', {}));
		},
		setCodeOpen(codeOpen: boolean) {
			if (closed || codeOpen === snapshot.codeOpen) return;
			// Hiding the editor leaves its current job running. Retry only a draft
			// superseded by an explicit inspector edit.
			if (!codeOpen || !resumeSource) return update({ codeOpen });
			resumeSource = false;
			const { source, input } = snapshot;
			submit(begin('source', { codeOpen }), source, input);
		},
		editSource(source: string) {
			if (closed || !snapshot.codeOpen || source === snapshot.source) return;
			resumeSource = false;
			presentationValues = {};
			const { input } = snapshot;
			const job = begin('source', { source, modified: false });
			timer = setTimeout(() => submit(job, source, input), defaults.codeDebounceMs);
		},
		setInput,
		/** Updates a shipped presentation control without regenerating geometry. */
		setPresentationInput(key: string, value: Input[string]) {
			if (!run || closed || snapshot.source !== snapshot.preset.source) return;
			if (!Object.hasOwn(snapshot.inputs, key)) return;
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
		reset: () => selectPreset(snapshot.preset.id),
		close() {
			cancel();
			closed = true;
			listeners.clear();
		}
	};
}
const keepValues = (values: Input, keep: (key: string) => boolean): Input =>
	Object.fromEntries(Object.entries(values).filter(([key]) => keep(key)));
