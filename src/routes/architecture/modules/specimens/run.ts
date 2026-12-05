import type { GraphDoc, GraphFailure } from '../../../../lib/core/dataflow';
import type { Vec3 } from '../../../../lib/core/geometry';
import type { PlaceableObject } from '../../../../lib/core/object';
import type { Occupancy } from '../../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../../lib/domain/module-connection';
import type { MemberGraph } from '../../../../lib/domain/structure';
import { createArchitectureGraphEvaluator } from '../../../../lib/world/architecture-graph';
import type { ArchitectureSite } from '../../../../lib/world/architecture-site';
import type { StudyRun } from '../projection';
import { checkOutputKinds, readUpstreamDoc } from '../study-runner';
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

/** One evaluated specimen and any external stair included in its projection. */
export type SpecimenRun = StudyRun &
	Readonly<{
		site: Site;
		occupancy: Occupancy;
		placed: readonly ConnectionSpec[];
		stair?: PlaceableObject;
		route?: readonly Vec3[];
		loadGraph?: MemberGraph;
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
	return specimen.stair ||
		doc.nodes.some(({ op }) => op === 'external-stair') ||
		stairOutputs.some((name) => Object.hasOwn(doc.outputs, name))
		? [...projectionOutputs, ...stairOutputs]
		: projectionOutputs;
}

/** Addresses the specimen plan through its own graph, occupies the massing and resolves the
 * stair's level ports, so the document carries concrete module and socket addresses. */
export function prepareSpecimen(specimen: StudySpecimen): PreparedSpecimen {
	const evaluator = createArchitectureGraphEvaluator();
	const plan = { revision: specimen.id, value: createSpecimenPlan(specimen) };
	const draft = readUpstreamDoc(createSpecimenDoc(specimen), 'site');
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
		const names = readOutputNames(doc, specimen);
		const mismatch = checkOutputKinds(doc, names);
		if (mismatch) return mismatch;
		const result = evaluator.evaluateGraph(doc, { inputs, seed: specimen.seed });
		if (!result.ok) return result;
		const outputs = result.value.outputs;
		const missing = names.find((name) => outputs[name] == null);
		if (missing)
			return {
				ok: false,
				code: 'invalid-document',
				message: `Missing ${missing} output value`,
				outputName: missing
			};
		return {
			ok: true,
			value: {
				...(outputs as unknown as Omit<SpecimenRun, 'site'>),
				site: readSpecimenSite(outputs.site as ArchitectureSite, specimen)
			}
		};
	};
	return {
		specimen,
		site,
		occupancy,
		doc: createSpecimenDoc(specimen, readSpecimenStops(site, specimen)),
		evaluate
	};
}
