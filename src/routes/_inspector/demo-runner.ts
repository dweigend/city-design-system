import type { Diagnostic } from '$lib/ui/code-editor';
import { readCityStudyLayers } from '$lib/scene/city-volume-projection';
import { resolveInput, type InputSchema } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import { defaults } from '../../config/inspector';
import { encodeFrame } from './codec';
import type { DemoCapture, DemoFrameReply, DemoReply, DemoRun } from './demo-wire';
import type { Frame, StageMetadata } from './types';
import * as read from './readers';
const { coordinate: number, object, oneOf, fields, optional } = read;
type PresetModule = {
	label: string;
	inputs: InputSchema;
	default: (values: Frame['input'], capture?: DemoCapture) => unknown;
};
type LoadPreset = (name: string) => Promise<unknown>;

const positive = read.checked(number, (zoom) => zoom > 0, 'expected a positive zoom');
const reliefRatio = read.checked(
	number,
	(relief) => relief >= 0 && relief <= 1,
	'expected relief between zero and one'
);
const count = read.checked(
	number,
	(n) => Number.isInteger(n) && n >= 0 && n <= defaults.codeMaxDrawables,
	'expected a drawable count'
);
function readCaptureList<const T extends string>(choices: readonly T[]) {
	return read.list(defaults.codeMaxReadings, (entry, path) => {
		const choice = choices.find((name) => name === entry);
		if (choice === undefined) read.invalid(path, 'expected a supported option');
		return choice;
	});
}
const scalar = optional(number);
const zoom = optional(positive);
const camera = fields(scalar, 'bearing', 'elevation');
const readCapture = optional(
	object({
		camera: optional(object(camera)),
		relief: optional(reliefRatio),
		show: optional(readCaptureList(familyNames)),
		levels: optional(readCaptureList(surfaceLevels)),
		zoom,
		bodyZoom: zoom
	})
);
const readCityStage = object({
	...fields(count, 'groundCount', 'envelopeCount', 'memberCount'),
	shares: object(fields(number, 'detached', 'block', 'center')),
	relief: reliefRatio,
	maxProfileScale: positive,
	peak: number,
	...fields(positive, 'levelHeightM', 'storeysPerLevel')
});
const readStage = object({
	label: read.text,
	view: optional(oneOf('iso', 'plan')),
	display: optional(oneOf('normal', 'transparency')),
	landscape: optional(read.bool),
	city: optional(readCityStage),
	fit: optional(object({ ...camera, ...fields(scalar, 'fill', 'width', 'zoom') })),
	points: optional(read.list(defaults.codeMaxStagePoints, read.point3))
});
function readPreset(value: unknown): PresetModule {
	if (!value || typeof value !== 'object') read.invalid('Preset', 'expected a module');
	const fields = Object.getOwnPropertyDescriptors(value);
	const label = read.text(read.property(fields.label, 'label'), 'label');
	const inputs = read.readInputSchema(read.property(fields.inputs, 'inputs'));
	const draw = read.property(fields.default, 'default');
	if (typeof draw !== 'function') read.invalid('default', 'expected a draw function');
	return { label, inputs, default: draw as PresetModule['default'] };
}
function diagnostic(error: unknown) {
	// CodeError is defined in the lazy compiler chunk.
	if (error instanceof Error && 'diagnostic' in error) return error.diagnostic as Diagnostic;
	return { message: error instanceof Error ? error.message : String(error) };
}
const generatorPrototype = Reflect.getPrototypeOf(
	Reflect.getPrototypeOf((function* () {})()) as object
);

const isProgressive = (value: unknown): value is Generator<unknown, unknown> =>
	Object.prototype.isPrototypeOf.call(generatorPrototype, value as object);
const readVisualization = object({
	stage: readStage,
	drawables: (value) => value,
	readings: optional((value) => value)
});

/** Reads one preview, then cooperatively runs any detail steps that yield without a frame. */
async function finishVisualization(
	progress: Generator<unknown, unknown>,
	publish: (value: unknown) => void,
	checkpoint?: () => Promise<void>
) {
	try {
		let step = progress.next();
		if (!step.done) publish(step.value);
		while (!step.done) {
			await checkpoint?.();
			step = progress.next();
			if (!step.done && step.value !== undefined)
				read.invalid('Visualization', 'expected detail steps or the final frame after the preview');
		}
		return step.value;
	} finally {
		progress.return(undefined);
	}
}

export function createDemoRunner(loadShipped: LoadPreset, loadEdited: LoadPreset) {
	const shipped = new Map<string, PresetModule>();
	let edited: { source: string; preset: string; module: PresetModule } | undefined;
	async function select({ preset, source }: DemoRun) {
		if (source !== undefined) {
			if (edited?.source === source && edited.preset === preset) return edited.module;
			return readPreset(await loadEdited(source));
		}
		const module = shipped.get(preset) ?? readPreset(await loadShipped(preset));
		shipped.set(preset, module);
		return module;
	}

	return async (
		run: DemoRun,
		loaded?: (revision: number) => void,
		publishPreview?: (preview: DemoFrameReply, transfer: ArrayBuffer[]) => void,
		checkpoint?: () => Promise<void>
	): Promise<{ reply: DemoReply; transfer?: ArrayBuffer[] }> => {
		const { revision, source, preset } = run;
		try {
			const start = performance.now();
			const capture = readCapture(run.capture, 'Capture');
			const module = await select(run);
			const prepared = performance.now();
			loaded?.(revision);
			const { inputs } = module;
			const matches = (key: string) =>
				Object.hasOwn(inputs, key) && read.kindOf(inputs[key]) === run.inputKinds[key];
			const values = Object.entries(run.values).filter(([key]) => matches(key));
			const input = resolveInput(inputs, Object.fromEntries(values));
			function encode(visualization: unknown) {
				const result = readVisualization(visualization, 'Visualization');
				const drawn = performance.now();
				const { view, display = 'normal', ...metadata } = result.stage;
				const stage: StageMetadata = { ...metadata, display };
				const { drawables, readings = [] } = result;
				const data = { kind: 'frame', input, view, drawables, readings };
				const { output: frame, transfer } = encodeFrame(data, inputs);
				if (stage.city) readCityStudyLayers(stage.city, frame.drawables);
				const encodeMs = performance.now() - drawn;
				let triangles = 0;
				for (const { shape } of frame.drawables)
					if (shape.kind === 'mesh') triangles += shape.indices.length / 3;
				const timing = { setupMs: prepared - start, drawMs: drawn - prepared, encodeMs, triangles };
				return { reply: { revision, ok: true as const, inputs, frame, stage, timing }, transfer };
			}
			let visualization = await module.default(input, capture);
			const preview = (value: unknown) => {
				const frame = encode(value);
				publishPreview?.(frame.reply, frame.transfer);
			};
			if (isProgressive(visualization))
				visualization = await finishVisualization(visualization, preview, checkpoint);
			const result = encode(visualization);
			if (source !== undefined) edited = { source, preset, module };
			return result;
		} catch (error) {
			return { reply: { revision, ok: false, diagnostic: diagnostic(error) } };
		}
	};
}
