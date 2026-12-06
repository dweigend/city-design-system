import { graphDefaults } from '$lib/world/architecture-graph';
import type { GraphDoc, GraphNode } from '../../../lib/core/dataflow';
import type { GraphEditorParameter } from '../../../lib/ui/graph-editor';
import type { AddressLatticeVariant } from '../../../lib/domain/city-volume';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	growthStepRange,
	type GrowthParameters
} from '../../../lib/world/architecture-graph';
import {
	architectureStudyRegistry,
	createEditedNode,
	readUpstreamDoc,
	readNodeParameters as readCatalogParameters
} from '../../../lib/world/architecture-studies';
import { studySizing } from './study-site';

/** The node settings the sidebar shares with the graph. */
export type StudyParameters = Readonly<{
	lattice: AddressLatticeVariant;
	storeys: number;
	basement?: boolean;
	steps: number;
	suggestions: boolean;
	system: string;
}>;

/** Operation that owns each shared setting. */
export const parameterOps = Object.freeze({
	lattice: 'address-space',
	storeys: 'address-space',
	basement: 'address-space',
	steps: 'grow-along-axis',
	suggestions: 'connect',
	system: 'bear'
} as const);

/** The canonical study pipeline with the given sidebar settings. */
export function createStudyDoc(
	{ lattice, storeys, basement = false, steps, suggestions, system }: StudyParameters,
	{ branchStoreys, anchor }: Omit<GrowthParameters, 'steps'> = {
		branchStoreys: graphDefaults.growthBranchStoreys
	}
): GraphDoc {
	return createArchitecturePipelineDoc({
		addressSpace: { lattice, sizing: studySizing, storeys, basement },
		growth: { steps, branchStoreys, ...(anchor !== undefined && { anchor }) },
		suggestions,
		system
	});
}

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function withStudyLevelCap(node: GraphNode): GraphNode {
	if (node.op !== 'address-space') return node;
	const params = record(node.params);
	if (!params.sizing || typeof params.sizing !== 'object') return node;
	const sizing = record(params.sizing);
	if (sizing.maxLevels !== undefined) return node;
	return {
		...node,
		params: { ...params, sizing: { ...sizing, maxLevels: studySizing.maxLevels } }
	};
}

/** Restores the study height cap and upgrades foundation outputs of saved studies. */
export function normalizeStudyDoc(doc: GraphDoc): GraphDoc {
	const output = doc.outputs.foundations;
	const layout = doc.outputs.layout;
	const legacyFoundation =
		!output ||
		(output.port === 'foundations' &&
			doc.nodes.some(({ id, op }) => id === output.node && op === 'occupied-site') &&
			doc.edges.some(
				({ from, to }) =>
					from.node === output.node &&
					from.port === 'structureSite' &&
					to.node === layout?.node &&
					to.port === 'site'
			));
	const bearingLayout =
		layout?.port === 'layout' &&
		doc.nodes.some(({ id, op }) => id === layout.node && op === 'bear');
	const outputs =
		legacyFoundation && bearingLayout
			? { ...doc.outputs, foundations: { node: layout.node, port: 'foundations' } }
			: doc.outputs;
	return { ...doc, nodes: doc.nodes.map(withStudyLevelCap), outputs };
}

/** Study output that each shared setting shapes. */
const parameterOutputs = Object.freeze({
	lattice: 'site',
	storeys: 'site',
	basement: 'site',
	steps: 'occupancy',
	suggestions: 'connections',
	system: 'layout'
} as const);

/** The operation feeding the result that a sidebar setting controls. */
export function readPrimaryNode(doc: GraphDoc, key: keyof StudyParameters) {
	const op = parameterOps[key];
	const upstream = readUpstreamDoc(doc, parameterOutputs[key]);
	if (!upstream) return undefined;
	const fed = upstream.outputs[parameterOutputs[key]].node;
	const direct = upstream.nodes.find((node) => node.id === fed && node.op === op);
	if (direct || key !== 'steps') return direct;
	const source = upstream.edges.find(({ to }) => to.node === fed && to.port === 'occupancy')?.from;
	return upstream.nodes.find((node) => node.id === source?.node && node.op === op);
}

/** Whether every required input of an operation has a writer in the document. */
export function hasStudyInputs(doc: GraphDoc, node: GraphNode): boolean {
	const specs = architectureStudyRegistry.get(node.op)?.portSpecs?.inputs ?? [];
	const wired = ({ node: target, port }: { node: string; port: string }, name: string) =>
		target === node.id && port === name;
	return specs.every(
		(spec) =>
			('optional' in spec && spec.optional === true) ||
			doc.edges.some(({ to }) => wired(to, spec.name)) ||
			doc.inputs?.some(({ to }) => wired(to, spec.name))
	);
}

/** Resets the generated growth settings when the plan addresses change. */
export function resetStudyGrowth(doc: GraphDoc): GraphDoc {
	const node = readPrimaryNode(doc, 'steps');
	if (!node) return doc;
	const params = { ...record(node.params) };
	delete params.anchor;
	params.branchStoreys = graphDefaults.growthBranchStoreys;
	return {
		...doc,
		nodes: doc.nodes.map((entry) => (entry === node ? { ...node, params } : entry))
	};
}

function readSetting(doc: GraphDoc, key: keyof StudyParameters): unknown {
	return record(readPrimaryNode(doc, key)?.params)[key];
}

/** Reads the sidebar settings from the primary node of each owning operation. Values the study
 * cannot show keep the fallback, so the sidebar always names a valid choice. */
export function readStudyParameters(
	doc: GraphDoc,
	fallback: StudyParameters,
	choices: Readonly<{ lattices: readonly string[]; systems: readonly string[] }>
): StudyParameters {
	const lattice = readSetting(doc, 'lattice');
	const suggestions = readSetting(doc, 'suggestions');
	const basement = readSetting(doc, 'basement');
	const system = readSetting(doc, 'system');
	return {
		storeys: readNumber('storeys', readSetting(doc, 'storeys'), fallback.storeys),
		steps: readPrimaryNode(doc, 'steps')
			? readNumber('steps', readSetting(doc, 'steps'), fallback.steps)
			: 0,
		lattice: choices.lattices.includes(lattice as string)
			? (lattice as AddressLatticeVariant)
			: fallback.lattice,
		basement: typeof basement === 'boolean' ? basement : (fallback.basement ?? false),
		suggestions: typeof suggestions === 'boolean' ? suggestions : fallback.suggestions,
		system: choices.systems.includes(system as string) ? (system as string) : fallback.system
	};
}

/** Writes one sidebar setting into the primary node of its owning operation only. */
export function setStudyParameter<K extends keyof StudyParameters>(
	doc: GraphDoc,
	key: K,
	value: StudyParameters[K]
): GraphDoc {
	const primary = readPrimaryNode(doc, key);
	return primary ? setNodeParameter(doc, primary.id, key, value) : doc;
}

/** Choice labels the sidebar already names, used for the same choices in the graph. */
export type ParameterChoices = Readonly<
	Record<string, readonly Readonly<{ value: string; label: string }>[]>
>;

/** Shared slider ranges for the sidebar and the graph node inspector. */
export const studyNumberControls = {
	storeys: {
		kind: 'number',
		label: 'Storeys',
		id: 'storeys',
		default: graphDefaults.defaultStoreys,
		min: graphDefaults.minStoreys,
		max: graphDefaults.maxStoreys,
		step: graphDefaults.storeyStep
	},
	steps: {
		kind: 'number',
		label: 'Growth steps',
		id: 'steps',
		default: graphDefaults.defaultGrowthSteps,
		...growthStepRange,
		step: graphDefaults.storeyStep
	}
} as const;

function readNumber(key: keyof typeof studyNumberControls, value: unknown, fallback: number) {
	const { min, max } = studyNumberControls[key];
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
		? value
		: fallback;
}

/** A choice value as words, such as `cell-union` → `Cell union`. */
function readChoiceLabel(value: string) {
	const words = value.replaceAll('-', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Limits the study applies to node parameters: the address height its cell budget allows and
 * the parameters it fixes, as `op/parameter`. */
export type ParameterLimits = Readonly<{ storeyCap?: number; fixed?: ReadonlySet<string> }>;

/** Whether a parameter changes the picture in the node's current state: the branch height
 * shapes only a growing tower (#296). */
function isLive(node: GraphNode, id: string) {
	return !(node.op === 'grow-along-axis' && id === 'branchStoreys' && !record(node.params).steps);
}

/** The editable parameters of one document node, as the operation registry describes them.
 * Choices the sidebar names keep its labels; the address height stops at the study's cap.
 * Parameters the study fixes, or that cannot change the picture now, are left out. */
export function readNodeParameters(
	node: GraphNode,
	choices: ParameterChoices = {},
	{ storeyCap, fixed }: ParameterLimits = {},
	result?: unknown
): GraphEditorParameter[] {
	const shown = readCatalogParameters(node, result).filter(
		({ id }) => isLive(node, id) && !fixed?.has(`${node.op}/${id}`)
	);
	return shown.map((parameter): GraphEditorParameter => {
		const { id, label } = parameter;
		if (parameter.kind === 'boolean')
			return { id, label, kind: 'boolean', value: parameter.value as boolean };
		if (parameter.kind === 'choice')
			return {
				id,
				label,
				kind: 'choice',
				value: parameter.value as string,
				options: parameter.options.map(
					(value) =>
						choices[id]?.find((option) => option.value === value) ?? {
							value,
							label: readChoiceLabel(value)
						}
				)
			};
		const capped = node.op === addressSpaceOp.id && id === 'storeys' && storeyCap !== undefined;
		const max = capped ? Math.min(parameter.max, storeyCap) : parameter.max;
		return {
			id,
			label,
			kind: 'number',
			value: Math.min(parameter.value as number, max),
			min: parameter.min,
			max,
			step: parameter.step,
			...(parameter.unit && { unit: parameter.unit })
		};
	});
}

/** Writes one editor parameter into one document node through the registry's description. */
export function setEditorParameter(
	doc: GraphDoc,
	nodeId: string,
	parameterId: string,
	value: unknown
): GraphDoc {
	return {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.id === nodeId ? withStudyLevelCap(createEditedNode(node, parameterId, value)) : node
		)
	};
}

/** Writes one parameter into one document node, leaving every other node untouched. */
export function setNodeParameter(
	doc: GraphDoc,
	nodeId: string,
	key: string,
	value: unknown
): GraphDoc {
	return {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.id === nodeId
				? withStudyLevelCap({ ...node, params: { ...record(node.params), [key]: value } })
				: node
		)
	};
}
