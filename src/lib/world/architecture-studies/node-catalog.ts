import type { GraphNode } from '../../core/dataflow';
import { spanReach } from '../../domain/module-connection';
import { bodyFrameRanges, bodyPierceDefaults, bodyShellRanges } from '../../domain/module-body';
import { latticeChoices, planGridChoices } from '../architecture-site';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import {
	architectureNodeSpecs,
	boxInsertDescription,
	createChoiceParameter,
	readShortId,
	createNumberParameter,
	createToggleParameter,
	type NodeDescription,
	type NodeParameter,
	type NodeParameterSpec,
	type Path
} from '../architecture-graph';
import { architectureStudyRegistry } from './registry';
import { frameRecipe, frameStudyRules } from './frame-study';
import { sinkRanges, sinkRecipe } from './sink-study';
import { defaultSpanMode, spanModes, spanRecipe, spanStudyReach } from './span-study';
import { shellCores, shellRecipe } from './shell-study';
import { pierceCores, pierceRecipe, pierceSelections } from './pierce-study';
import { randomHouseConfigRevision } from './random-house';
import { studyVersion } from './study-recipe';

export type { NodeDescription, NodeParameter, NodeParameterSpec };

const versioned = { version: studyVersion } as const;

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
	createNumberParameter(['offsetM'], 'Shell offset', bodyShellRanges.offsetM, 'm'),
	createNumberParameter(['facets'], 'Facets', bodyShellRanges.facets),
	createNumberParameter(['rimM'], 'Rim', bodyShellRanges.rimM, 'm'),
	createNumberParameter(['yawDeg'], 'Shell yaw', bodyFrameRanges.yawDeg, '°')
];

const descriptions: readonly NodeDescription[] = [
	{
		op: 'study-site',
		label: 'Study plan',
		create: () => ({ ...versioned, grid: defaultPlanGrid }),
		parameters: [
			createChoiceParameter(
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
		parameters: [createChoiceParameter(['lattice'], 'Lattice', latticeChoices, defaultLattice)]
	},
	{ op: 'study-preset', label: 'Study preset', create: () => versioned, parameters: [] },
	{ op: 'carrier-showcase', label: 'Carrier showcase', create: () => versioned, parameters: [] },
	{
		op: 'random-house',
		label: 'Random house',
		create: () => ({ ...versioned, configRevision: randomHouseConfigRevision }),
		parameters: []
	},
	recipe(frameRecipe, 'Frame study', [createChoiceParameter(['rule'], 'Rule', frameStudyRules)], {
		rule: frameStudyRules[0]
	}),
	recipe(sinkRecipe, 'Sink study', [
		createNumberParameter(['depthM'], 'Insertion depth', sinkRanges.depthM, 'm'),
		createNumberParameter(['clearanceM'], 'Joint', sinkRanges.clearanceM, 'm'),
		createToggleParameter(['twoHosts'], 'Two hosts')
	]),
	recipe(spanRecipe, 'Span study', [
		createChoiceParameter(['mode'], 'Mode', spanModes, defaultSpanMode),
		createNumberParameter(['maxSpanM'], 'Reach', spanStudyReach, 'm'),
		createToggleParameter(['blocked'], 'Blocked')
	]),
	recipe(shellRecipe, 'Shell study', [
		...shellChoices,
		createChoiceParameter(['core'], 'Core', shellCores),
		createToggleParameter(['guest'], 'Roof guest')
	]),
	recipe(pierceRecipe, 'Pierce study', [
		...shellChoices,
		createChoiceParameter(['core'], 'Core', pierceCores),
		createChoiceParameter(['selection'], 'Selection', pierceSelections),
		createNumberParameter(['protrusion'], 'Protrusion', bodyPierceDefaults.protrusion)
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
	{ op: 'gangway-end-bearings', label: 'Gangway seats', create: () => undefined, parameters: [] }
];

const byOp = new Map([...architectureNodeSpecs, ...descriptions].map((entry) => [entry.op, entry]));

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

function parameterSpecs(node: GraphNode): readonly NodeParameterSpec[] {
	const specs = readNodeDescription(node.op)?.parameters ?? [];
	if (node.op !== spanRecipe.id || readAt(node.params, ['choices', 'blocked']) !== true)
		return specs;
	return specs.map((spec) =>
		spec.kind === 'number' && spec.path[1] === 'maxSpanM' ? { ...spec, ...spanReach } : spec
	);
}

/** Reads recipe choices from the evaluated node, then authored values and defaults. */
export function readNodeParameters(node: GraphNode, result?: unknown): NodeParameter[] {
	return parameterSpecs(node).map((spec) => {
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
	const spec = parameterSpecs(node).find(({ path }) => path.join('.') === id);
	if (!spec || !accepts(spec, value)) return node;
	const radians = spec.kind === 'number' && spec.radians && typeof value === 'number';
	const stored = radians ? value / degreesPerRadian : value;
	return { ...node, params: writeAt(node.params, spec.path, stored) };
}

/** A readable node title: the operation label, followed by its subject or its own ID when
 * several nodes of one operation need telling apart. */
export function readNodeLabel(node: GraphNode): string {
	const description = readNodeDescription(node.op);
	if (!description) return readShortId(node.id);
	const subject = description.subject?.(record(node.params));
	if (subject) return `${description.label} ${subject}`;
	if (node.id === node.op) return description.label;
	const copy = node.id.startsWith(`${node.op}-`)
		? node.id.slice(node.op.length + 1)
		: readShortId(node.id);
	return `${description.label} ${copy}`;
}

/** A new node of a registered operation with its palette parameters. */
export function createArchitectureNode(op: string, id: string): GraphNode | undefined {
	const description = readNodeDescription(op);
	if (!description || description.requiresAddresses) return undefined;
	const params = description.create();
	return params === undefined ? { id, op } : { id, op, params };
}
