import type { GraphNode } from '../../core/dataflow';
import {
	bodyFrameRanges,
	bodyPierceDefaults,
	bodyPlacementDefaults,
	bodyPlacementRanges,
	bodyShellRanges,
	bodyShellThicknessM,
	worldBodyFrame,
	type BodyPlacementParameters
} from '../../domain/module-body';
import { spanReach } from '../../domain/module-connection';
import { latticeChoices, planGridChoices } from '../architecture-site';
import { structuralSystems } from '../architecture-structure';
import {
	defaultLattice,
	defaultPlanGrid,
	defaults,
	spanStudyDefaults
} from '../../../config/module-study';
import { architectureStudyRegistry } from './registry';
import { growthStepRange } from '../architecture-graph';
import { externalStairFigures } from '../architecture-graph';
import { frameRecipe, frameStudyRules } from './frame-study';
import { sinkRanges, sinkRecipe } from './sink-study';
import { defaultSpanMode, spanModes, spanRecipe } from './span-study';
import { shellCores, shellRecipe } from './shell-study';
import { pierceCores, pierceRecipe, pierceSelections } from './pierce-study';
import { studySizing } from './study-site';
import { studyVersion } from './study-recipe';

type Path = readonly (string | number)[];
type Range = Readonly<{ min: number; max: number; step: number; default: number }>;

/** One editable scalar inside a node's parameters, addressed by its path. */
export type NodeParameterSpec = Readonly<{ path: Path; label: string; unit?: string }> &
	(
		| (Readonly<{ kind: 'number' }> &
				Range &
				/** Stored in radians while the range and the display use degrees. */
				Readonly<{ radians?: boolean }>)
		| Readonly<{ kind: 'boolean'; default: boolean }>
		| Readonly<{ kind: 'choice'; options: readonly string[]; default: string }>
	);

/** A parameter spec with its stable ID and the node's current value. Numbers in radians are
 * reported in degrees, as the range is. */
export type NodeParameter = NodeParameterSpec &
	Readonly<{ id: string; value: number | boolean | string }>;

/** What an operation looks like in an editor: its label, new parameters and editable fields. */
export type NodeDescription = Readonly<{
	op: string;
	label: string;
	/** The editor cannot author all the addresses required by this operation. */
	requiresAddresses?: true;
	/** Geometric preconditions of the operation. */
	description?: string;
	/** Parameters of a node added from a palette. */
	create: () => unknown;
	parameters: readonly NodeParameterSpec[];
	/** The body, guest or frame a node acts on, shown after the label. */
	subject?: (params: Readonly<Record<string, unknown>>) => string | undefined;
}>;

const versioned = { version: studyVersion } as const;
const profiles = [
	'cell-union',
	'box',
	'faceted-round'
] as const satisfies readonly BodyPlacementParameters['profile'][];
const storeyRange: Range = {
	min: defaults.minStoreys,
	max: defaults.maxStoreys,
	step: defaults.storeyStep,
	default: defaults.defaultStoreys
};
const axes = ['X', 'Y', 'Z'] as const;
const boxInsertDescription =
	'Sink and pierce anchors need axis-aligned box bodies. Host faces share one frame, and the cut poses the guest into that frame.';
const builtSpanModes = spanModes.filter((mode) => mode !== 'off');

const number = (path: Path, label: string, range: Range, unit?: string): NodeParameterSpec => ({
	path,
	label,
	kind: 'number',
	min: range.min,
	max: range.max,
	step: range.step,
	default: range.default,
	...(unit && { unit })
});
const toggle = (path: Path, label: string, initial = false): NodeParameterSpec => ({
	path,
	label,
	kind: 'boolean',
	default: initial
});
const choice = (
	path: Path,
	label: string,
	options: readonly string[],
	initial = options[0]
): NodeParameterSpec => ({ path, label, kind: 'choice', options, default: initial });
const perAxis = (path: string, label: string, range: Range, unit?: string) =>
	axes.map((axis, index) => number([path, index], `${label} ${axis}`, range, unit));
const yaw = (path: Path, label: string): NodeParameterSpec => {
	const { min, max, step, default: initial } = bodyFrameRanges.yawDeg;
	return {
		path,
		label,
		kind: 'number',
		min,
		max,
		step,
		default: initial,
		unit: '°',
		radians: true
	};
};

function recipe(
	op: { id: string; configRevision: string },
	label: string,
	parameters: readonly NodeParameterSpec[],
	choices: Readonly<Record<string, unknown>> = {}
): NodeDescription {
	return {
		op: op.id,
		label,
		create: () => ({ ...versioned, configRevision: op.configRevision, choices }),
		parameters: parameters.map((spec) => ({ ...spec, path: ['choices', ...spec.path] }))
	};
}

const shellChoices = [
	number(['offsetM'], 'Shell offset', bodyShellRanges.offsetM, 'm'),
	number(['facets'], 'Facets', bodyShellRanges.facets),
	number(['rimM'], 'Rim', bodyShellRanges.rimM, 'm'),
	number(['yawDeg'], 'Shell yaw', bodyFrameRanges.yawDeg, '°')
];

function last(id: string): string {
	try {
		const parts: unknown = JSON.parse(id);
		const tail: unknown = Array.isArray(parts) ? (parts as unknown[]).at(-1) : undefined;
		if (typeof tail === 'string') return last(tail);
	} catch {
		// A plain ID is its own subject.
	}
	return id;
}

const text = (value: unknown) => (typeof value === 'string' && value ? last(value) : undefined);
const owner = (value: unknown) =>
	text((value as Readonly<{ module?: unknown }> | undefined)?.module);

const descriptions: readonly NodeDescription[] = [
	{
		op: 'address-space',
		label: 'Address space',
		create: () => ({
			lattice: defaultLattice,
			sizing: studySizing,
			storeys: defaults.defaultStoreys,
			basement: false
		}),
		parameters: [
			choice(['lattice'], 'Lattice', latticeChoices, defaultLattice),
			number(['storeys'], 'Storeys', storeyRange),
			toggle(['basement'], 'Basement')
		]
	},
	{ op: 'define-port', label: 'Port', create: () => undefined, parameters: [] },
	{ op: 'match-ports', label: 'Port matches', create: () => undefined, parameters: [] },
	{ op: 'check-clearance', label: 'Clearance check', create: () => undefined, parameters: [] },
	{
		op: 'connect',
		label: 'Connections',
		create: () => ({ suggestions: true }),
		parameters: [toggle(['suggestions'], 'Suggestions', true)]
	},
	{
		op: 'bear',
		label: 'Structure',
		description: 'Frame uses shared lattice joints and rejects non-identity body fits.',
		create: () => ({ system: structuralSystems.ids[0] }),
		parameters: [choice(['system'], 'System', structuralSystems.ids)]
	},
	{ op: 'gravity', label: 'Gravity', create: () => undefined, parameters: [] },
	{
		op: 'study-site',
		label: 'Study plan',
		create: () => ({ ...versioned, grid: defaultPlanGrid }),
		parameters: [
			choice(
				['grid'],
				'Plan grid',
				planGridChoices.map(({ id }) => id),
				defaultPlanGrid
			)
		]
	},
	{
		op: 'identify-study-site',
		label: 'Study site',
		create: () => ({ ...versioned, lattice: defaultLattice }),
		parameters: [choice(['lattice'], 'Lattice', latticeChoices, defaultLattice)]
	},
	{ op: 'study-preset', label: 'Study preset', create: () => versioned, parameters: [] },
	{ op: 'carrier-showcase', label: 'Carrier showcase', create: () => versioned, parameters: [] },
	{ op: 'random-house', label: 'Random house', create: () => versioned, parameters: [] },
	recipe(frameRecipe, 'Frame study', [choice(['rule'], 'Rule', frameStudyRules)], {
		rule: frameStudyRules[0]
	}),
	recipe(sinkRecipe, 'Sink study', [
		number(['depthM'], 'Insertion depth', sinkRanges.depthM, 'm'),
		number(['clearanceM'], 'Joint', sinkRanges.clearanceM, 'm'),
		toggle(['twoHosts'], 'Two hosts')
	]),
	recipe(spanRecipe, 'Span study', [
		choice(['mode'], 'Mode', spanModes, defaultSpanMode),
		number(
			['maxSpanM'],
			'Reach',
			{ ...spanReach, default: spanStudyDefaults.spanStudyReachDefaultM },
			'm'
		),
		toggle(['blocked'], 'Blocked')
	]),
	recipe(shellRecipe, 'Shell study', [
		...shellChoices,
		choice(['core'], 'Core', shellCores),
		toggle(['guest'], 'Roof guest')
	]),
	recipe(pierceRecipe, 'Pierce study', [
		...shellChoices,
		choice(['core'], 'Core', pierceCores),
		choice(['selection'], 'Selection', pierceSelections),
		number(['protrusion'], 'Protrusion', bodyPierceDefaults.protrusion)
	]),
	{ op: 'select-span-ports', label: 'Span ports', create: () => versioned, parameters: [] },
	{ op: 'place-study-bodies', label: 'Study bodies', create: () => undefined, parameters: [] },
	{
		op: 'insert-study-guests',
		label: 'Study guests',
		description: boxInsertDescription,
		create: () => undefined,
		parameters: []
	},
	{ op: 'gangway-end-bearings', label: 'Gangway seats', create: () => undefined, parameters: [] },
	{
		op: 'grow-along-axis',
		label: 'Growth',
		create: () => ({
			steps: defaults.defaultGrowthSteps,
			branchStoreys: defaults.growthBranchStoreys
		}),
		parameters: [
			number(['steps'], 'Growth steps', {
				...growthStepRange,
				step: defaults.storeyStep,
				default: defaults.defaultGrowthSteps
			}),
			number(['branchStoreys'], 'Branch storeys', {
				...storeyRange,
				default: defaults.growthBranchStoreys
			})
		]
	},
	{ op: 'occupied-site', label: 'Occupied site', create: () => undefined, parameters: [] },
	{
		op: 'external-stair',
		requiresAddresses: true,
		label: 'External stair',
		create: () => ({ id: 'stair', figure: externalStairFigures[0], stops: [] }),
		parameters: [
			choice(['figure'], 'Figure', externalStairFigures),
			number(
				['widthM'],
				'Width',
				{
					min: defaults.stairControlMinM,
					max: defaults.stairControlMaxM,
					step: defaults.stairControlStepM,
					default: defaults.stairControlWidthM
				},
				'm'
			),
			toggle(['plinth'], 'Plinth'),
			toggle(['rail'], 'Rail')
		]
	},
	{
		op: 'height-bands',
		requiresAddresses: true,
		label: 'Height bands',
		create: () => ({ bands: [] }),
		parameters: []
	},
	{
		op: 'core-dock',
		requiresAddresses: true,
		label: 'Core dock',
		create: () => ({ id: 'core', storeys: defaults.defaultStoreys, docks: [] }),
		parameters: [number(['storeys'], 'Core storeys', storeyRange)],
		subject: ({ id }) => text(id)
	},
	{ op: 'body-state', label: 'Body state', create: () => undefined, parameters: [] },
	{
		op: 'body-frame',
		label: 'Frame',
		create: () => ({
			...versioned,
			frame: 'frame',
			parent: worldBodyFrame.frame,
			pivotM: worldBodyFrame.originM,
			offsetM: worldBodyFrame.originM,
			yawRad: worldBodyFrame.yawRad
		}),
		parameters: [
			yaw(['yawRad'], 'Yaw'),
			...axes
				.slice(0, -1)
				.map((axis, index) =>
					number(['offsetM', index], `Offset ${axis}`, bodyFrameRanges.offsetM, 'm')
				)
		],
		subject: ({ frame }) => text(frame)
	},
	{
		op: 'body-placement',
		requiresAddresses: true,
		description: 'An occupied slot owns each placed body. This operation requires a slot address.',
		label: 'Body',
		create: () => ({
			...versioned,
			...bodyPlacementDefaults,
			body: '',
			frame: worldBodyFrame.frame
		}),
		parameters: [
			choice(['profile'], 'Profile', profiles, bodyPlacementDefaults.profile),
			...perAxis('fill', 'Fill', bodyPlacementRanges.fill),
			number(['setbackM'], 'Setback', bodyPlacementRanges.setbackM, 'm')
		],
		subject: ({ body }) => text(body)
	},
	{
		op: 'body-shell',
		requiresAddresses: true,
		label: 'Shell',
		create: () => ({
			...versioned,
			body: 'shell',
			core: [],
			frame: worldBodyFrame.frame,
			offsetM: bodyShellRanges.offsetM.default,
			thicknessM: bodyShellThicknessM,
			facets: bodyShellRanges.facets.default,
			rimM: bodyShellRanges.rimM.default
		}),
		parameters: [
			number(['offsetM'], 'Offset', bodyShellRanges.offsetM, 'm'),
			number(['facets'], 'Facets', bodyShellRanges.facets),
			number(['rimM'], 'Rim', bodyShellRanges.rimM, 'm')
		],
		subject: ({ body }) => text(body)
	},
	{
		op: 'body-insert',
		description: boxInsertDescription,
		requiresAddresses: true,
		label: 'Insert',
		create: () => ({
			...versioned,
			guest: '',
			hosts: [],
			depthM: sinkRanges.depthM.default,
			clearanceM: sinkRanges.clearanceM.default,
			mode: 'sink'
		}),
		parameters: [
			choice(['mode'], 'Mode', ['sink', 'pierce']),
			number(['depthM'], 'Depth', sinkRanges.depthM, 'm'),
			number(['clearanceM'], 'Joint', sinkRanges.clearanceM, 'm')
		],
		subject: ({ guest }) => text(guest)
	},
	{
		op: 'body-span',
		description: 'Each landing cut needs an axis-aligned box in the same local frame as its cut.',
		requiresAddresses: true,
		label: 'Span',
		create: () => ({ ...versioned, mode: defaultSpanMode, ends: [] }),
		parameters: [
			choice(['mode'], 'Mode', builtSpanModes, defaultSpanMode),
			number(['maxSpanM'], 'Reach', spanReach, 'm')
		],
		subject: ({ ends }) =>
			Array.isArray(ends) && ends.length === 2 ? `${owner(ends[0])} – ${owner(ends[1])}` : undefined
	},
	{
		op: 'body-support',
		requiresAddresses: true,
		label: 'Support',
		create: () => versioned,
		parameters: [],
		subject: ({ seat }) => owner(seat)
	},
	{ op: 'placed-site', label: 'Placed site', create: () => undefined, parameters: [] }
];

const byOp = new Map(descriptions.map((entry) => [entry.op, entry]));

/** Every registered operation with its editor description, in registry order. */
export function listArchitectureNodes(): readonly NodeDescription[] {
	return architectureStudyRegistry.ids.flatMap((id) => byOp.get(id) ?? []);
}

/** The editor description of an operation, or undefined for an unregistered one. */
export function readNodeDescription(op: string): NodeDescription | undefined {
	return architectureStudyRegistry.get(op) ? byOp.get(op) : undefined;
}

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function readAt(params: unknown, path: Path): unknown {
	let value = params;
	for (const key of path) value = record(value)[key];
	return value;
}

const degreesPerRadian = /* Exact arithmetic: a half turn in degrees. */ 180 / Math.PI;

/** Whether a value, in the unit the editor shows, is valid for the parameter. */
function accepts(spec: NodeParameterSpec, value: unknown): value is number | boolean | string {
	if (spec.kind === 'boolean') return typeof value === 'boolean';
	if (spec.kind === 'choice') return typeof value === 'string' && spec.options.includes(value);
	return typeof value === 'number' && value >= spec.min && value <= spec.max;
}

function readValue(spec: NodeParameterSpec, raw: unknown) {
	const shown = spec.kind === 'number' && spec.radians && typeof raw === 'number';
	const value = shown ? raw * degreesPerRadian : raw;
	return accepts(spec, value) ? value : undefined;
}

/** Reads recipe choices from the evaluated node, then authored values and defaults. */
export function readNodeParameters(node: GraphNode, result?: unknown): NodeParameter[] {
	return (readNodeDescription(node.op)?.parameters ?? []).map((spec) => {
		const authored = readAt(node.params, spec.path);
		const isPierceChoice =
			node.op === pierceRecipe.id && (spec.path[1] === 'core' || spec.path[1] === 'selection');
		const resolved =
			spec.path[0] === 'choices'
				? readAt(result, isPierceChoice ? spec.path.slice(1) : spec.path)
				: undefined;
		return {
			...spec,
			id: spec.path.join('.'),
			value: readValue(spec, resolved) ?? readValue(spec, authored) ?? spec.default
		};
	});
}

function writeAt(params: unknown, [key, ...rest]: Path, value: unknown): unknown {
	const next = rest.length ? writeAt(readAt(params, [key]), rest, value) : value;
	if (typeof key === 'number') {
		const list: unknown[] = Array.isArray(params) ? [...(params as unknown[])] : [];
		list[key] = next;
		return list;
	}
	return { ...record(params), [key]: next };
}

/** A copy of the node with one parameter set, or the node itself when the ID or value is not
 * valid for its operation. Degrees convert to radians where the parameter is stored so. */
export function createEditedNode(node: GraphNode, id: string, value: unknown): GraphNode {
	const spec = readNodeDescription(node.op)?.parameters.find(({ path }) => path.join('.') === id);
	if (!spec || !accepts(spec, value)) return node;
	const radians = spec.kind === 'number' && spec.radians && typeof value === 'number';
	const stored = radians ? value / degreesPerRadian : value;
	return { ...node, params: writeAt(node.params, spec.path, stored) };
}

/** A readable node title: the operation label, followed by its subject or its own ID when
 * several nodes of one operation need telling apart. */
export function readNodeLabel(node: GraphNode): string {
	const description = readNodeDescription(node.op);
	if (!description) return last(node.id);
	const subject = description.subject?.(record(node.params));
	if (subject) return `${description.label} ${subject}`;
	if (node.id === node.op) return description.label;
	const copy = node.id.startsWith(`${node.op}-`)
		? node.id.slice(node.op.length + 1)
		: last(node.id);
	return `${description.label} ${copy}`;
}

/** A new node of a registered operation with its palette parameters. */
export function createArchitectureNode(op: string, id: string): GraphNode | undefined {
	const description = readNodeDescription(op);
	if (!description || description.requiresAddresses) return undefined;
	const params = description.create();
	return params === undefined ? { id, op } : { id, op, params };
}
