import { readCityStudyLayers } from '$lib/scene/city-volume-projection';
import { defineInput, resolveInput, type InputSchema } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import { defaults } from '../../config/inspector';
import { encodeOutput } from './codec';
import type { DemoCapture, DemoFrameReply, DemoReply, DemoRun } from './demo-wire';
import { descriptors, invalid, property } from './input';
import {
	bool,
	coordinate,
	object,
	oneOf,
	optional,
	point3,
	readArray,
	readTag,
	type Reader,
	text
} from './readers';
import type { Frame, StageMetadata } from './types';

type PresetModule = {
	label: string;
	inputs: InputSchema;
	default: (values: Frame['input'], capture?: DemoCapture) => unknown;
};
type LoadPreset = (name: string) => Promise<unknown>;

const readCaptureZoom: Reader<number> = (value, path) => {
	const zoom = coordinate(value, path);
	if (zoom <= 0) invalid(path, 'expected a positive zoom');
	return zoom;
};
const readCaptureRelief: Reader<number> = (value, path) => {
	const relief = coordinate(value, path);
	if (relief < 0 || relief > 1) invalid(path, 'expected relief between zero and one');
	return relief;
};

function readCaptureList<const T extends string>(choices: readonly T[]): Reader<T[]> {
	return (value, path) =>
		readArray(value, path, defaults.codeMaxReadings, (entry, at) => {
			const choice = choices.find((name) => name === entry);
			if (choice === undefined) invalid(at, 'expected a supported option');
			return choice;
		});
}

const readCapture = optional(
	object(
		{
			camera: optional(
				object({ bearing: optional(coordinate), elevation: optional(coordinate) }, [])
			),
			relief: optional(readCaptureRelief),
			show: optional(readCaptureList(familyNames)),
			levels: optional(readCaptureList(surfaceLevels)),
			zoom: optional(readCaptureZoom),
			bodyZoom: optional(readCaptureZoom)
		},
		[]
	)
);

const readCount: Reader<number> = (value, path) => {
	const count = coordinate(value, path);
	if (!Number.isInteger(count) || count < 0 || count > defaults.codeMaxDrawables)
		invalid(path, 'expected a drawable count');
	return count;
};

const cityFields = {
	groundCount: readCount,
	envelopeCount: readCount,
	memberCount: readCount,
	shares: object({ detached: coordinate, block: coordinate, center: coordinate }, [
		'detached',
		'block',
		'center'
	]),
	relief: readCaptureRelief,
	maxProfileScale: readCaptureZoom,
	peak: coordinate,
	levelHeightM: readCaptureZoom,
	storeysPerLevel: readCaptureZoom
};
const readCityStage = object(cityFields, [
	'groundCount',
	'envelopeCount',
	'memberCount',
	'shares',
	'relief',
	'maxProfileScale',
	'peak',
	'levelHeightM',
	'storeysPerLevel'
]);

const readStage = object(
	{
		label: text,
		view: optional(oneOf({ iso: true, plan: true })),
		display: optional(oneOf({ normal: true, transparency: true })),
		landscape: optional(bool),
		city: optional(readCityStage),
		fit: optional(
			object(
				{
					bearing: optional(coordinate),
					elevation: optional(coordinate),
					fill: optional(coordinate),
					width: optional(coordinate),
					zoom: optional(coordinate)
				},
				[]
			)
		),
		points: optional((value, path) => readArray(value, path, defaults.codeMaxStagePoints, point3))
	},
	['label']
);

const inputMetadata = {
	label: text,
	group: optional(text),
	description: optional(text),
	commit: optional(oneOf({ live: true, release: true }))
};
const readNumber = object(
	{
		...inputMetadata,
		kind: optional(oneOf({ number: true })),
		min: coordinate,
		max: coordinate,
		step: coordinate,
		unit: text,
		default: coordinate
	},
	['label', 'min', 'max', 'step', 'unit', 'default']
);
const readBoolean = object(
	{
		...inputMetadata,
		kind: oneOf({ boolean: true }),
		default: bool
	},
	['label', 'kind', 'default']
);
const choiceValue = (value: unknown, path: string) =>
	typeof value === 'string' ? value : coordinate(value, path);
const readChoiceOption = object({ value: choiceValue, label: text }, ['value', 'label']);
const readChoice = object(
	{
		...inputMetadata,
		kind: oneOf({ choice: true }),
		default: choiceValue,
		options: (value, path) => readArray(value, path, defaults.codeMaxReadings, readChoiceOption)
	},
	['label', 'kind', 'default', 'options']
);

function readPreset(value: unknown): PresetModule {
	if (!value || typeof value !== 'object') invalid('Preset', 'expected a module');
	const fields = Object.getOwnPropertyDescriptors(value);
	const label = text(property(fields.label, 'label'), 'label');
	const inputs = descriptors(property(fields.inputs, 'inputs'), 'inputs');
	const draw = property(fields.default, 'default');
	if (typeof draw !== 'function') invalid('default', 'expected a draw function');
	const keys = Reflect.ownKeys(inputs);
	if (keys.length > defaults.codeMaxReadings) invalid('inputs', 'too many input fields');
	const entries = keys.map((key) => {
		if (typeof key !== 'string' || !/^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(key))
			invalid('inputs', 'expected a parameter name');
		const path = `inputs.${key}`;
		const value = property(inputs[key], path);
		const kind = descriptors(value, path).kind;
		const reader = !kind
			? readNumber
			: {
					number: readNumber,
					choice: readChoice,
					boolean: readBoolean
				}[oneOf({ number: true, choice: true, boolean: true })(readTag(value, path), path)];
		return [key, reader(value, path)] as const;
	});
	return {
		label,
		inputs: defineInput(Object.fromEntries(entries)),
		default: draw as PresetModule['default']
	};
}

function diagnostic(error: unknown) {
	if (error instanceof Error && 'diagnostic' in error) {
		// CodeError is defined in the lazy compiler chunk.
		return error.diagnostic as { message: string; from?: number; to?: number };
	}
	return { message: error instanceof Error ? error.message : String(error) };
}

const generatorPrototype = Reflect.getPrototypeOf(
	Reflect.getPrototypeOf((function* () {})()) as object
);

function isProgressive(value: unknown): value is Generator<unknown, unknown> {
	return (
		!!value &&
		typeof value === 'object' &&
		Object.prototype.isPrototypeOf.call(generatorPrototype, value)
	);
}

function encodeVisualization(
	visualization: unknown,
	revision: number,
	input: Frame['input'],
	inputs: InputSchema,
	start: number,
	prepared: number
): { reply: DemoFrameReply; transfer: ArrayBuffer[] } {
	const result = object(
		{
			stage: readStage,
			drawables: (value) => value,
			readings: optional((value) => value)
		},
		['stage', 'drawables']
	)(visualization, 'Visualization');
	const drawn = performance.now();
	const { view, ...metadata } = result.stage;
	const stage: StageMetadata = { ...metadata, display: metadata.display ?? 'normal' };
	const { output: frame, transfer } = encodeOutput(
		{
			kind: 'frame',
			input,
			view,
			drawables: result.drawables,
			readings: result.readings ?? []
		},
		inputs
	);
	if (frame.kind !== 'frame') throw new Error('Expected a visualization frame');
	if (stage.city) readCityStudyLayers(stage.city, frame.drawables);
	const timing = {
		setupMs: prepared - start,
		drawMs: drawn - prepared,
		encodeMs: performance.now() - drawn,
		triangles: frame.drawables.reduce(
			(count, { shape }) => count + (shape.kind === 'mesh' ? shape.indices.length / 3 : 0),
			0
		)
	};
	return { reply: { revision, ok: true, inputs, frame, stage, timing }, transfer };
}

/** Reads one preview, then cooperatively runs any detail steps that yield without a frame. */
async function finishVisualization(
	progress: Generator<unknown, unknown>,
	publish: (value: unknown) => void,
	checkpoint?: () => Promise<void>
) {
	try {
		const preview = progress.next();
		if (preview.done) return preview.value;
		publish(preview.value);
		while (true) {
			await checkpoint?.();
			const step = progress.next();
			if (step.done) return step.value;
			if (step.value !== undefined)
				invalid('Visualization', 'expected detail steps or the final frame after the preview');
		}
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
		const loaded = shipped.get(preset);
		if (loaded) return loaded;
		const module = readPreset(await loadShipped(preset));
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
			const values = Object.fromEntries(
				Object.entries(run.values).filter(
					([key]) =>
						Object.hasOwn(module.inputs, key) &&
						(module.inputs[key].kind ?? 'number') === run.inputKinds[key]
				)
			);
			const input = resolveInput(module.inputs, values);
			let visualization = await module.default(input, capture);
			if (isProgressive(visualization)) {
				visualization = await finishVisualization(
					visualization,
					(preview) => {
						const interim = encodeVisualization(
							preview,
							revision,
							input,
							module.inputs,
							start,
							prepared
						);
						publishPreview?.(interim.reply, interim.transfer);
					},
					checkpoint
				);
			}
			const result = encodeVisualization(
				visualization,
				revision,
				input,
				module.inputs,
				start,
				prepared
			);
			if (source !== undefined) edited = { source, preset, module };
			return result;
		} catch (error) {
			return { reply: { revision, ok: false, diagnostic: diagnostic(error) } };
		}
	};
}
