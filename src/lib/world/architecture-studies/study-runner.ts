import type { GraphDoc, GraphFailure, GraphInputs } from '../../core/dataflow';
import { defaults } from '../../../config/module-study';
import {
	addressSpaceOp,
	createAddressSpaceRunner,
	type AddressSpaceParameters
} from '../architecture-graph';
import { createArchitectureStudyEvaluator } from './registry';
import type { Occupancy } from '../../domain/module-body';
import type { ConnectionSpec } from '../../domain/module-connection';
import type { ArchitectureSite, PlanInput } from '../architecture-site';
import type { GrowthParameters, OccupancyEdits } from '../architecture-graph';
import { readCanonicalOccupied, readOccupiedStudy, type StudyResult } from './study-execution';
import { executionDoc, readExecutionKey, readLiveDoc, readUpstreamDoc } from './study-document';
import {
	validateOutputKinds,
	checkStudyRunOutputs,
	hasDirectOccupancy,
	invalidStudy,
	readStudyResult
} from './study-results';

/** An external value and the revision that changes whenever the value does. */
export type StudyBinding = Readonly<{ revision: string; value: unknown }>;

type Outcome<T> = Readonly<{ ok: true; value: T }> | GraphFailure<string>;
type CanonicalStudy = Readonly<{
	site: ArchitectureSite;
	occupancy: Occupancy;
	edits: OccupancyEdits;
	placed: readonly ConnectionSpec[];
	presetBodies?: StudyResult['bodies'];
	growth: GrowthParameters;
	system: string;
	suggestions: boolean;
}>;

function readKey(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>) {
	const revisions = Object.entries(bindings).map(([id, { revision }]) => [id, revision]);
	return JSON.stringify([executionDoc(doc), revisions]);
}

function bound(doc: GraphDoc, bindings: Readonly<Record<string, StudyBinding>>): GraphInputs {
	return Object.fromEntries(
		(doc.inputs ?? []).flatMap(({ id }) =>
			Object.hasOwn(bindings, id) ? [[id, bindings[id]]] : []
		)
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

	let prepared: { key: string; value: ReturnType<typeof readCanonicalOccupied> } | undefined;

	function evaluateCanonical(
		input: CanonicalStudy,
		bindings: Readonly<Record<string, StudyBinding>>
	) {
		const { site, occupancy, edits, placed, growth, presetBodies } = input;
		const key = JSON.stringify([
			readRevision(site),
			bindings.occupancy.revision,
			bindings.edits.revision,
			growth
		]);
		if (prepared?.key !== key)
			prepared = {
				key,
				value: readCanonicalOccupied(site, occupancy, edits, growth.steps, presetBodies, growth)
			};
		if (!prepared.value) return;
		try {
			return readOccupiedStudy(prepared.value, placed, input);
		} catch (error) {
			// The graph driver reports the failure at its node and port.
			if (!(error instanceof RangeError)) throw error;
		}
	}

	function readRevision(value: object) {
		let revision = revisions.get(value);
		if (revision === undefined) revisions.set(value, (revision = `r${revisionCount++}`));
		return revision;
	}

	function evaluate(
		doc: GraphDoc,
		bindings: Readonly<Record<string, StudyBinding>>,
		seed?: number
	) {
		const live = readLiveDoc(doc);
		const result = evaluator.evaluateGraph(live, { inputs: bound(live, bindings), seed });
		return result.ok ? { ok: true as const, value: result.value } : result;
	}

	return {
		/** A stable revision for a value, which changes only when the value is replaced. */
		readRevision,
		/** A binding with an identity-based revision for a caller-owned immutable value. */
		bind(value: object): StudyBinding {
			return { revision: readRevision(value), value };
		},

		/** Evaluates only what feeds the site output, so the site is known before any occupancy. */
		readSite(doc: GraphDoc, plan: StudyBinding, canonical?: GraphDoc): Outcome<ArchitectureSite> {
			const upstream = readUpstreamDoc(doc, 'site');
			if (!upstream) return invalidStudy('Expected a site output');
			const mismatch = validateOutputKinds(upstream, ['site']);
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
		/** Reads the effective occupancy without evaluating downstream body edits and structure. */
		readOccupancy(
			doc: GraphDoc,
			bindings: Readonly<Record<string, StudyBinding>>,
			seed?: number
		): Outcome<Occupancy> {
			const live = readLiveDoc(doc);
			if (bindings.occupancy && !live.outputs.occupancy && hasDirectOccupancy(live))
				return { ok: true, value: bindings.occupancy.value as Occupancy };
			const upstream = readUpstreamDoc(doc, 'occupancy');
			if (!upstream) return invalidStudy('Expected an occupancy output');
			const mismatch = validateOutputKinds(upstream, ['occupancy']);
			if (mismatch) return mismatch;
			const outcome = evaluate(upstream, bindings, seed);
			return outcome.ok
				? { ok: true, value: outcome.value.outputs.occupancy as Occupancy }
				: outcome;
		},
		/** Evaluates the whole pipeline over the plan, occupancy and placements. */
		readRun(
			doc: GraphDoc,
			bindings: Readonly<Record<string, StudyBinding>>,
			options: Readonly<{
				canonical?: CanonicalStudy;
				seed?: number;
				requireGeometry?: boolean;
			}> = {}
		): Outcome<StudyResult> {
			const mismatch =
				checkStudyRunOutputs(doc) ??
				(options.requireGeometry ? validateOutputKinds(doc, ['geometry']) : undefined);
			if (mismatch) return mismatch;
			return runs(JSON.stringify([readKey(doc, bindings), options.seed]), () => {
				const canonical = options.canonical && evaluateCanonical(options.canonical, bindings);
				if (canonical) return { ok: true, value: canonical };
				const outcome = evaluate(doc, bindings, options.seed);
				if (!outcome.ok) return outcome;
				const { outputs, nodes } = outcome.value;
				return readStudyResult(doc, outputs, nodes, bindings);
			});
		}
	};
}
