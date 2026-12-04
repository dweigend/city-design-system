import type { GraphDoc, GraphFailure, GraphInputs } from '../../../lib/core/dataflow';
import {
	architecturePipelineRegistry,
	createArchitectureGraphEvaluator
} from '../../../lib/world/architecture-graph';
import type { Occupancy } from '../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../lib/domain/module-connection';
import type { ArchitectureSite } from '../../../lib/world/architecture-site';
import type { StudyRun } from './projection';

/** An external value and the revision that changes whenever the value does. */
export type StudyBinding = Readonly<{ revision: string; value: unknown }>;

type Outcome<T> = Readonly<{ ok: true; value: T }> | GraphFailure<string>;

/** The port kind each study output must carry, so a rewired output cannot reach the projection
 * with a value of another shape. */
const outputKinds = Object.freeze({
	site: 'site',
	occupancy: 'occupancy',
	placed: 'connection-specs',
	connections: 'connections',
	layout: 'bearing-layout',
	graph: 'member-graph',
	loads: 'loads',
	gravity: 'gravity'
});
const studyOutputs = ['connections', 'layout', 'graph', 'loads', 'gravity'] as const;

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** The nodes that feed one named output, with only their wires and inputs. */
export function readUpstreamDoc(doc: GraphDoc, output: string): GraphDoc | undefined {
	const end = doc.outputs[output];
	if (!end) return undefined;
	const kept = new Set([end.node]);
	for (let grew = true; grew;) {
		grew = false;
		for (const { from, to } of doc.edges)
			if (kept.has(to.node) && !kept.has(from.node)) {
				kept.add(from.node);
				grew = true;
			}
	}
	return {
		format: doc.format,
		nodes: doc.nodes.filter(({ id }) => kept.has(id)),
		edges: doc.edges.filter(({ to }) => kept.has(to.node)),
		inputs: (doc.inputs ?? []).filter(({ to }) => kept.has(to.node)),
		outputs: { [output]: end }
	};
}

function readKey(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
	const nodes = doc.nodes.map((node) => ({ ...node, position: undefined }));
	const revisions = Object.entries(bindings).map(([id, { revision }]) => [id, revision]);
	return JSON.stringify([{ ...doc, nodes }, revisions]);
}

function bound(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>): GraphInputs {
	return Object.fromEntries(
		(doc.inputs ?? []).flatMap(({ id }) => (bindings[id] ? [[id, bindings[id]]] : []))
	);
}

function invalid(message: string): GraphFailure<string> {
	return { ok: false, code: 'invalid-document', message };
}

/** Declares the first named output whose port does not carry the kind the study reads. */
export function checkOutputKinds(
	doc: GraphDoc,
	names: readonly (keyof typeof outputKinds)[]
): GraphFailure<string> | undefined {
	for (const outputName of names) {
		const end = doc.outputs[outputName];
		if (!end) return { ...invalid(`Expected the ${outputName} output`), outputName };
		const op = doc.nodes.find(({ id }) => id === end.node)?.op;
		const specs = op === undefined ? undefined : architecturePipelineRegistry.get(op)?.portSpecs;
		const kind = specs?.outputs.find(({ name }) => name === end.port)?.kind;
		const expected = outputKinds[outputName];
		if (kind !== expected)
			return {
				ok: false,
				code: 'output-kind-mismatch',
				message: `The ${outputName} output needs ${expected}, but ${end.node}.${end.port} gives ${kind ?? 'an unknown kind'}`,
				nodeId: end.node,
				port: end.port,
				outputName
			};
	}
	return undefined;
}

/** Older graphs may omit the output when the external occupancy directly feeds every adapter. */
function hasDirectOccupancy(doc: GraphDoc): boolean {
	const adapters = doc.nodes.filter(({ op }) => op === 'occupied-site');
	return (
		adapters.length > 0 &&
		adapters.every(
			({ id: node }) =>
				doc.inputs?.some(
					({ id, to }) => id === 'occupancy' && to.node === node && to.port === 'occupancy'
				) && !doc.edges.some(({ to }) => to.node === node && to.port === 'occupancy')
		)
	);
}

function checkStudyRunOutputs(doc: GraphDoc): GraphFailure<string> | undefined {
	const required: (keyof typeof outputKinds)[] = ['site', ...studyOutputs];
	if (doc.outputs.occupancy || !hasDirectOccupancy(doc)) required.push('occupancy');
	if (doc.outputs.placed) required.push('placed');
	return checkOutputKinds(doc, required);
}

/** Remembers the most recent results by key; a hit becomes the most recent again. */
function createRecent<T>(capacity: number) {
	const entries = new Map<string, T>();
	return (key: string, create: () => T) => {
		const value = entries.has(key) ? (entries.get(key) as T) : create();
		entries.delete(key);
		entries.set(key, value);
		if (entries.size > capacity) entries.delete(entries.keys().next().value as string);
		return value;
	};
}

/** One shared architecture evaluator for the page. Repeated reads with an unchanged document
 * (positions aside) and unchanged input revisions return the same result object, so the stage
 * and the built state stay put while the reader drags a node. The live and the canonical graph
 * can both be current, so each memo keeps two results. */
export function createStudyRunner() {
	const evaluator = createArchitectureGraphEvaluator();
	const revisions = new WeakMap<object, string>();
	let revisionCount = 0;
	const sites = createRecent<Outcome<ArchitectureSite>>(2);
	const runs =
		createRecent<Outcome<StudyRun & { occupancy: Occupancy; placed: readonly ConnectionSpec[] }>>(
			2
		);

	function evaluate(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
		const result = evaluator.evaluateGraph(doc, { inputs: bound(doc, bindings) });
		return result.ok ? { ok: true as const, value: record(result.value.outputs) } : result;
	}

	return {
		/** A stable revision for a value, which changes only when the value is replaced. */
		readRevision(value: object) {
			let revision = revisions.get(value);
			if (revision === undefined) revisions.set(value, (revision = `r${revisionCount++}`));
			return revision;
		},
		/** Evaluates only what feeds the site output, so the site is known before any occupancy. */
		readSite(doc: GraphDoc, plan: StudyBinding): Outcome<ArchitectureSite> {
			const upstream = readUpstreamDoc(doc, 'site');
			if (!upstream) return invalid('Expected a site output');
			const mismatch = checkOutputKinds(upstream, ['site']);
			if (mismatch) return mismatch;
			return sites(readKey(upstream, { plan }), () => {
				const outcome = evaluate(upstream, { plan });
				return outcome.ok ? { ok: true, value: outcome.value.site as ArchitectureSite } : outcome;
			});
		},
		/** Evaluates the whole pipeline over the plan, occupancy and placements. */
		readRun(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
			const mismatch = checkStudyRunOutputs(doc);
			if (mismatch) return mismatch;
			return runs(readKey(doc, bindings), () => {
				const outcome = evaluate(doc, bindings);
				if (!outcome.ok) return outcome;
				const missing = studyOutputs.filter((name) => !(name in outcome.value));
				if (missing.length) return invalid(`Expected the outputs ${missing.join(', ')}`);
				return {
					ok: true,
					value: {
						...(outcome.value as unknown as StudyRun),
						occupancy: (outcome.value.occupancy ?? bindings.occupancy.value) as Occupancy,
						placed: (outcome.value.placed ?? bindings.placed.value) as readonly ConnectionSpec[]
					}
				};
			});
		}
	};
}
