import type { GraphDoc, GraphFailure, GraphInputs } from '../../../lib/core/dataflow';
import { createArchitectureGraphEvaluator } from '../../../lib/world/architecture-graph';
import type { ArchitectureSite } from '../../../lib/world/architecture-site';
import type { StudyRun } from './projection';

/** An external value and the revision that changes whenever the value does. */
export type StudyBinding = Readonly<{ revision: string; value: unknown }>;

type Outcome<T> = Readonly<{ ok: true; value: T }> | GraphFailure<string>;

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
	const runs = createRecent<Outcome<StudyRun>>(2);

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
			return sites(readKey(upstream, { plan }), () => {
				const outcome = evaluate(upstream, { plan });
				return outcome.ok ? { ok: true, value: outcome.value.site as ArchitectureSite } : outcome;
			});
		},
		/** Evaluates the whole pipeline over the plan, occupancy and placements. */
		readRun(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>): Outcome<StudyRun> {
			return runs(readKey(doc, bindings), () => {
				const outcome = evaluate(doc, bindings);
				if (!outcome.ok) return outcome;
				const missing = studyOutputs.filter((name) => !(name in outcome.value));
				if (missing.length) return invalid(`Expected the outputs ${missing.join(', ')}`);
				return { ok: true, value: outcome.value as unknown as StudyRun };
			});
		}
	};
}
