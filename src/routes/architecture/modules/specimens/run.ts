import type { GraphDoc, GraphFailure } from '../../../../lib/core/dataflow';
import { readModuleBodies, type Occupancy } from '../../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../../lib/domain/module-connection';
import {
	validateOutputKinds,
	createStudyRunner,
	type StudyResult
} from '../../../../lib/world/architecture-studies';
import type { ResolvedDockBearing } from '../../../../lib/world/architecture-structure';
import type { Site } from '../study-site';
import {
	createSpecimenDoc,
	createSpecimenPlan,
	readSpecimenOccupancy,
	readSpecimenMassing,
	readSpecimenSite,
	readSpecimenStops,
	type StudySpecimen
} from './specimen';

/** The specimen's addressed site, massing and canonical graph, ready to evaluate. */
export type PreparedSpecimen = Readonly<{
	specimen: StudySpecimen;
	site: Site;
	occupancy: Occupancy;
	doc: GraphDoc;
	evaluate: (doc: GraphDoc) => SpecimenOutcome;
}>;

/** One evaluated specimen and any external stair included in its projection. */
export type SpecimenRun = StudyResult &
	Readonly<{
		site: Site;
		docks?: readonly ResolvedDockBearing[];
	}>;

/** A specimen run or the graph failure that stopped it. */
export type SpecimenOutcome = Readonly<{ ok: true; value: SpecimenRun }> | GraphFailure<string>;

const placed: readonly ConnectionSpec[] = [];
const projectionOutputs = [
	'site',
	'occupancy',
	'placed',
	'connections',
	'foundations',
	'layout',
	'graph',
	'loads',
	'gravity'
] as const;
const stairOutputs = ['stair', 'route', 'loadGraph'] as const;

function readOutputNames(doc: GraphDoc, specimen: StudySpecimen) {
	const stair =
		specimen.stair ||
		doc.nodes.some(({ op }) => op === 'external-stair') ||
		stairOutputs.some((name) => Object.hasOwn(doc.outputs, name))
			? stairOutputs
			: [];
	return [
		...projectionOutputs,
		...stair,
		...(specimen.core || Object.hasOwn(doc.outputs, 'docks') ? (['docks'] as const) : [])
	];
}

/** Addresses the specimen plan through its own graph, occupies the massing and resolves the
 * stair's level ports, so the document carries concrete module and socket addresses. */
export function prepareSpecimen(specimen: StudySpecimen): PreparedSpecimen {
	const runner = createStudyRunner();
	const plan = { revision: specimen.id, value: createSpecimenPlan(specimen) };
	const addressed = runner.readSite(createSpecimenDoc(specimen), plan);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = readSpecimenSite(addressed.value, specimen);
	const seed = readSpecimenOccupancy(site, specimen);
	const massing = readSpecimenMassing(site, specimen);
	const fillDoc = createSpecimenDoc(specimen, [], massing);
	const inputs = {
		plan,
		occupancy: { revision: `${specimen.id}/massing`, value: seed },
		placed: { revision: 'none', value: placed }
	};
	let occupancy = seed;
	if (massing.heightBands || massing.coreDock) {
		const filled = runner.readOccupancy(fillDoc, inputs, specimen.seed);
		if (!filled.ok) throw new RangeError(filled.message);
		occupancy = filled.value;
	}
	const stops = readSpecimenStops(site, specimen, readModuleBodies(site, occupancy));

	const adapted = new WeakMap<StudyResult, SpecimenRun>();
	const evaluate = (doc: GraphDoc): SpecimenOutcome => {
		const names = readOutputNames(doc, specimen);
		const mismatch = validateOutputKinds(doc, names);
		if (mismatch) return mismatch;
		const result = runner.readRun(doc, inputs, { seed: specimen.seed });
		if (!result.ok) return result;
		const missing = names.find((name) => name !== 'docks' && result.value[name] == null);
		if (missing)
			return {
				ok: false,
				code: 'invalid-document',
				message: `Missing ${missing} output value`,
				outputName: missing
			};
		const cached = adapted.get(result.value);
		if (cached) return { ok: true, value: cached };
		const value: SpecimenRun = {
			...result.value,
			docks: result.value.dockContacts,
			site: readSpecimenSite(result.value.site, specimen)
		};
		adapted.set(result.value, value);
		return { ok: true, value };
	};
	return {
		specimen,
		site,
		occupancy,
		doc: createSpecimenDoc(specimen, stops, massing),
		evaluate
	};
}
