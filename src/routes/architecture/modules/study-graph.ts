import type { GraphDoc } from '../../../lib/core/dataflow';
import type { LatticeVariant } from '../../../lib/domain/city-volume';
import { createArchitecturePipelineDoc } from '../../../lib/world/architecture-graph';
import { studySizing } from './study-site';

/** The node settings the sidebar shares with the graph. */
export type StudyParameters = Readonly<{
	lattice: LatticeVariant;
	suggestions: boolean;
	system: string;
}>;

/** Operation that owns each shared setting. */
export const parameterOps = Object.freeze({
	lattice: 'address-space',
	suggestions: 'connect',
	system: 'bear'
} as const);

/** The canonical study pipeline with the given sidebar settings. */
export function createStudyDoc({ lattice, suggestions, system }: StudyParameters): GraphDoc {
	return createArchitecturePipelineDoc({
		addressSpace: { lattice, sizing: studySizing },
		suggestions,
		system
	});
}

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function readSetting(doc: GraphDoc, key: keyof StudyParameters): unknown {
	const node = doc.nodes.find(({ op }) => op === parameterOps[key]);
	return record(node?.params)[key];
}

/** Reads the sidebar settings from the first node of each owning operation. Values the study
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
		lattice: choices.lattices.includes(lattice as string)
			? (lattice as LatticeVariant)
			: fallback.lattice,
		suggestions: typeof suggestions === 'boolean' ? suggestions : fallback.suggestions,
		system: choices.systems.includes(system as string) ? (system as string) : fallback.system
	};
}

/** Writes one sidebar setting into every node of its owning operation. */
export function setStudyParameter<K extends keyof StudyParameters>(
	doc: GraphDoc,
	key: K,
	value: StudyParameters[K]
): GraphDoc {
	return {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === parameterOps[key]
				? { ...node, params: { ...record(node.params), [key]: value } }
				: node
		)
	};
}
