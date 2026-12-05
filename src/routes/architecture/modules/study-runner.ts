import type { GraphDoc, GraphFailure, GraphInputs } from '../../../lib/core/dataflow';
import { defaults } from '../../../config/module-study';
import {
	addressSpaceOp,
	createAddressSpaceRunner,
	type AddressSpaceParameters
} from '../../../lib/world/architecture-graph';
import {
	architectureStudyRegistry,
	createArchitectureStudyEvaluator
} from '../../../lib/world/architecture-studies';
import type { ModuleBody, Occupancy } from '../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../lib/domain/module-connection';
import type { ArchitectureSite, PlanInput } from '../../../lib/world/architecture-site';
import type { StudyRun } from './projection';

/** An external value and the revision that changes whenever the value does. */
export type StudyBinding = Readonly<{ revision: string; value: unknown }>;

type Outcome<T> = Readonly<{ ok: true; value: T }> | GraphFailure<string>;
type StudyResult = StudyRun &
	Readonly<{
		occupancy: Occupancy;
		placed: readonly ConnectionSpec[];
		bodies?: readonly ModuleBody[];
		graphNodes?: Readonly<Record<string, unknown>>;
	}>;

/** The port kind each study output must carry, so a rewired output cannot reach the projection
 * with a value of another shape. */
const outputKinds = Object.freeze({
	site: 'site',
	bodies: 'module-bodies',
	occupancy: 'occupancy',
	foundations: 'parts',
	placed: 'connection-specs',
	connections: 'connections',
	layout: 'bearing-layout',
	graph: 'member-graph',
	loads: 'loads',
	gravity: 'gravity',
	stair: 'object',
	route: 'polyline',
	loadGraph: 'member-graph',
	docks: 'dock-bearings',
	geometry: 'body-geometry'
});
const studyOutputs = ['connections', 'layout', 'graph', 'loads', 'gravity'] as const;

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

/** The nodes that feed at least one named output of the document. */
export function readLiveNodes(doc: GraphDoc): ReadonlySet<string> {
	const live = new Set(Object.values(doc.outputs).map(({ node }) => node));
	for (let grew = true; grew;) {
		grew = false;
		for (const { from, to } of doc.edges)
			if (live.has(to.node) && !live.has(from.node)) {
				live.add(from.node);
				grew = true;
			}
	}
	return live;
}

/** The document without the nodes that feed no output. A node added in the editor stays out of
 * the run until it is wired toward a result, so the rest of the study keeps working. */
export function readLiveDoc(doc: GraphDoc): GraphDoc {
	const live = readLiveNodes(doc);
	if (live.size === doc.nodes.length) return doc;
	return {
		...doc,
		nodes: doc.nodes.filter(({ id }) => live.has(id)),
		edges: doc.edges.filter(({ from, to }) => live.has(from.node) && live.has(to.node)),
		inputs: (doc.inputs ?? []).filter(({ to }) => live.has(to.node))
	};
}

function executionDoc(doc: GraphDoc) {
	const live = readLiveDoc(doc);
	const nodes = live.nodes.map((node) => ({ ...node, position: undefined }));
	return { ...live, nodes };
}

/** Identifies the evaluation document, ignoring node positions in the editor. */
export function readExecutionKey(doc: GraphDoc) {
	return JSON.stringify(executionDoc(doc));
}

function readKey(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
	const revisions = Object.entries(bindings).map(([id, { revision }]) => [id, revision]);
	return JSON.stringify([executionDoc(doc), revisions]);
}

function bound(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>): GraphInputs {
	return Object.fromEntries(
		(doc.inputs ?? []).flatMap(({ id }) => (bindings[id] ? [[id, bindings[id]]] : []))
	);
}

function readCanonicalSite(
	upstream: GraphDoc,
	canonical: GraphDoc,
	plan: StudyBinding,
	addressSite: ReturnType<typeof createAddressSpaceRunner>
) {
	const expected = readUpstreamDoc(canonical, 'site');
	if (expected?.nodes.length !== 1 || readExecutionKey(upstream) !== readExecutionKey(expected))
		return;
	const [address] = expected.nodes;
	if (address.op !== addressSpaceOp.id) return;
	const result = addressSite(plan.value as PlanInput, address.params as AddressSpaceParameters);
	if (result.ok) return result;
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
		const specs = op === undefined ? undefined : architectureStudyRegistry.get(op)?.portSpecs;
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
	if (doc.outputs.bodies) required.push('bodies');
	if (doc.outputs.placed) required.push('placed');
	if (doc.outputs.foundations) required.push('foundations');
	if (doc.outputs.geometry) required.push('geometry');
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
 * and the built state stay put while the reader drags a node. Successful recent sites and runs
 * remain available when the reader switches back. */
export function createStudyRunner() {
	const evaluator = createArchitectureStudyEvaluator();
	const addressSite = createAddressSpaceRunner();
	const revisions = new WeakMap<object, string>();
	let revisionCount = 0;
	const sites = createRecent<Outcome<ArchitectureSite>>(defaults.recentSites);
	const runs = createRecent<Outcome<StudyResult>>(defaults.recentRuns);

	function readRevision(value: object) {
		let revision = revisions.get(value);
		if (revision === undefined) revisions.set(value, (revision = `r${revisionCount++}`));
		return revision;
	}

	function evaluate(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
		const live = readLiveDoc(doc);
		const result = evaluator.evaluateGraph(live, { inputs: bound(live, bindings) });
		return result.ok ? { ok: true as const, value: result.value } : result;
	}

	return {
		/** A stable revision for a value, which changes only when the value is replaced. */
		readRevision,
		/** An unedited preset can be recreated with the same input revision on a revisit. */
		bind(value: object, preset?: readonly [site: object, preset: object]): StudyBinding {
			const revision = preset
				? `preset:${preset.map(readRevision).join('/')}`
				: readRevision(value);
			return { revision, value };
		},
		/** Evaluates only what feeds the site output, so the site is known before any occupancy. */
		readSite(doc: GraphDoc, plan: StudyBinding, canonical?: GraphDoc): Outcome<ArchitectureSite> {
			const upstream = readUpstreamDoc(doc, 'site');
			if (!upstream) return invalid('Expected a site output');
			const mismatch = checkOutputKinds(upstream, ['site']);
			if (mismatch) return mismatch;
			return sites(readKey(upstream, { plan }), () => {
				// The page owns its canonical site, so it can keep the freshly built geometry.
				const direct = canonical && readCanonicalSite(upstream, canonical, plan, addressSite);
				if (direct) return direct;
				const outcome = evaluate(upstream, { plan });
				return outcome.ok
					? { ok: true, value: outcome.value.outputs.site as ArchitectureSite }
					: outcome;
			});
		},
		/** Evaluates the whole pipeline over the plan, occupancy and placements. */
		readRun(
			doc: GraphDoc,
			bindings: Readonly<Record<string, StudyBinding>>,
			readCanonical?: () => StudyResult | undefined
		): Outcome<StudyResult> {
			const mismatch = checkStudyRunOutputs(doc);
			if (mismatch) return mismatch;
			return runs(readKey(doc, bindings), () => {
				const canonical = readCanonical?.();
				if (canonical) return { ok: true, value: canonical };
				const outcome = evaluate(doc, bindings);
				if (!outcome.ok) return outcome;
				const { outputs, nodes } = outcome.value;
				const missing = studyOutputs.filter((name) => !(name in outputs));
				if (missing.length) return invalid(`Expected the outputs ${missing.join(', ')}`);
				return {
					ok: true,
					value: {
						...(outputs as unknown as StudyRun),
						graphNodes: nodes,
						occupancy: (outputs.occupancy ?? bindings.occupancy.value) as Occupancy,
						placed: (outputs.placed ?? bindings.placed.value) as readonly ConnectionSpec[]
					}
				};
			});
		}
	};
}
