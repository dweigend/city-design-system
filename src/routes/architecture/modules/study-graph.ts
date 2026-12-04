import type { GraphDoc, GraphNode } from '../../../lib/core/dataflow';
import type { GraphEditorParameter } from '../../../lib/ui/graph-editor';
import type { AddressLatticeVariant } from '../../../lib/domain/city-volume';
import {
	createArchitecturePipelineDoc,
	growthStepRange
} from '../../../lib/world/architecture-graph';
import { defaults } from '../../../config/module-study';
import { studySizing } from './study-site';

/** The node settings the sidebar shares with the graph. */
export type StudyParameters = Readonly<{
	lattice: AddressLatticeVariant;
	storeys: number;
	steps: number;
	suggestions: boolean;
	system: string;
}>;

/** Operation that owns each shared setting. */
export const parameterOps = Object.freeze({
	lattice: 'address-space',
	storeys: 'address-space',
	steps: 'grow-along-axis',
	suggestions: 'connect',
	system: 'bear'
} as const);

/** The canonical study pipeline with the given sidebar settings. */
export function createStudyDoc({
	lattice,
	storeys,
	steps,
	suggestions,
	system
}: StudyParameters): GraphDoc {
	return createArchitecturePipelineDoc({
		addressSpace: { lattice, sizing: studySizing, storeys },
		growth: { steps, branchStoreys: defaults.growthBranchStoreys },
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

/** Restores the study's height cap on imported addressing nodes that predate it. */
export function normalizeStudyDoc(doc: GraphDoc): GraphDoc {
	return { ...doc, nodes: doc.nodes.map(withStudyLevelCap) };
}

/** Study output that each shared setting shapes. */
const parameterOutputs = Object.freeze({
	lattice: 'site',
	storeys: 'site',
	steps: 'occupancy',
	suggestions: 'connections',
	system: 'layout'
} as const);

/** The node the sidebar shows for a setting: the one that feeds the study output the setting
 * shapes, or else the first node of the owning operation. */
export function readPrimaryNode(doc: GraphDoc, key: keyof StudyParameters) {
	const op = parameterOps[key];
	const fed = doc.outputs[parameterOutputs[key]]?.node;
	const source =
		key === 'steps' && doc.nodes.find(({ id }) => id === fed)?.op === 'occupied-site'
			? doc.edges.find(({ to }) => to.node === fed && to.port === 'occupancy')?.from.node
			: fed;
	const feeding = doc.nodes.find((node) => node.id === source && node.op === op);
	return feeding ?? doc.nodes.find((node) => node.op === op);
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
	const system = readSetting(doc, 'system');
	return {
		storeys: readNumber('storeys', readSetting(doc, 'storeys'), fallback.storeys),
		steps: readNumber('steps', readSetting(doc, 'steps'), fallback.steps),
		lattice: choices.lattices.includes(lattice as string)
			? (lattice as AddressLatticeVariant)
			: fallback.lattice,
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

/** Choice lists of the node parameters the study can edit. */
export type ParameterChoices = Readonly<
	Record<'lattice' | 'system', readonly Readonly<{ value: string; label: string }>[]>
>;

const parameterLabels = { lattice: 'Lattice', suggestions: 'Suggestions', system: 'Structure' };

/** Shared slider ranges for the sidebar and the graph node inspector. */
export const studyNumberControls = {
	storeys: {
		kind: 'number',
		label: 'Storeys',
		id: 'storeys',
		default: defaults.defaultStoreys,
		min: defaults.minStoreys,
		max: defaults.maxStoreys,
		step: 1
	},
	steps: {
		kind: 'number',
		label: 'Growth steps',
		id: 'steps',
		default: defaults.defaultGrowthSteps,
		...growthStepRange,
		step: 1
	}
} as const;

function readNumber(key: keyof typeof studyNumberControls, value: unknown, fallback: number) {
	const { min, max } = studyNumberControls[key];
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
		? value
		: fallback;
}

/** The editable parameters of one document node, read from that node's own parameters. */
export function readNodeParameters(
	node: GraphNode,
	choices: ParameterChoices
): GraphEditorParameter[] {
	const params = record(node.params);
	return (Object.keys(parameterOps) as (keyof StudyParameters)[]).flatMap(
		(key): GraphEditorParameter[] => {
			if (parameterOps[key] !== node.op) return [];
			if (key === 'storeys' || key === 'steps') {
				const control = studyNumberControls[key];
				return [{ ...control, value: readNumber(key, params[key], control.default) }];
			}
			const label = parameterLabels[key];
			if (key === 'suggestions')
				return [{ id: key, label, kind: 'boolean', value: params[key] === true }];
			return [
				{ id: key, label, kind: 'choice', value: String(params[key]), options: choices[key] }
			];
		}
	);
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
