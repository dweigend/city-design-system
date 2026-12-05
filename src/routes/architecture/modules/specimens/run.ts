import type { GraphDoc, GraphFailure } from '../../../../lib/core/dataflow';
import type { Vec3 } from '../../../../lib/core/geometry';
import type { PlaceableObject } from '../../../../lib/core/object';
import type { Occupancy } from '../../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../../lib/domain/module-connection';
import type { MemberGraph } from '../../../../lib/domain/structure';
import { createArchitectureGraphEvaluator } from '../../../../lib/world/architecture-graph';
import type { ArchitectureSite } from '../../../../lib/world/architecture-site';
import type { StudyRun } from '../projection';
import { readUpstreamDoc } from '../study-runner';
import type { Site } from '../study-site';
import {
	createSpecimenDoc,
	createSpecimenPlan,
	readSpecimenOccupancy,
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

/** One evaluated specimen: the study run plus the stair, its centerline and the load graph. */
export type SpecimenRun = StudyRun &
	Readonly<{
		occupancy: Occupancy;
		placed: readonly ConnectionSpec[];
		stair: PlaceableObject;
		route: readonly Vec3[];
		loadGraph: MemberGraph;
	}>;

/** A specimen run or the graph failure that stopped it. */
export type SpecimenOutcome = Readonly<{ ok: true; value: SpecimenRun }> | GraphFailure<string>;

const placed: readonly ConnectionSpec[] = [];

/** Addresses the specimen plan through its own graph, occupies the massing and resolves the
 * stair's level ports, so the document carries concrete module and socket addresses. */
export function prepareSpecimen(specimen: StudySpecimen): PreparedSpecimen {
	const evaluator = createArchitectureGraphEvaluator();
	const plan = { revision: specimen.id, value: createSpecimenPlan(specimen) };
	const draft = readUpstreamDoc(createSpecimenDoc(specimen, []), 'site');
	if (!draft) throw new RangeError('A specimen document needs a site output');
	const addressed = evaluator.evaluateGraph(draft, { inputs: { plan } });
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = readSpecimenSite(addressed.value.outputs.site as ArchitectureSite, specimen);
	const occupancy = readSpecimenOccupancy(site, specimen);
	const inputs = {
		plan,
		occupancy: { revision: `${specimen.id}/massing`, value: occupancy },
		placed: { revision: 'none', value: placed }
	};
	const evaluate = (doc: GraphDoc): SpecimenOutcome => {
		const result = evaluator.evaluateGraph(doc, { inputs, seed: specimen.seed });
		if (!result.ok) return result;
		const outputs = result.value.outputs;
		if (!outputs.stair || !outputs.gravity)
			return { ok: false, code: 'invalid-document', message: 'Expected stair and gravity outputs' };
		return { ok: true, value: outputs as unknown as SpecimenRun };
	};
	return {
		specimen,
		site,
		occupancy,
		doc: createSpecimenDoc(specimen, readSpecimenStops(site, specimen)),
		evaluate
	};
}
