import { readStudyBearings } from './study-bearings';
import type { AcceptanceInput } from './types';
import { readSinkStudy, readStudyInsertId, type SinkStudyParams } from '../architecture-studies';
import { sinkCellM as cellM } from '../architecture-studies';
const firstStorey = /* Exact arithmetic: first above-grade level. */ 1;
const datum = /* Exact arithmetic: grade in metres. */ 0;
/** Supplies measured post-cut solids and foundation paths to variant acceptance. */
export function generate(seed: number, params: SinkStudyParams): AcceptanceInput {
	const { geometry, occupancy, bearing, gravity, bodies, revision, layout } = readSinkStudy(
		seed,
		params
	);
	const cutSolids = geometry.sinkSolids ?? [];
	const measured = new Set(cutSolids.map(({ body }) => body));
	return {
		geometry,
		revision,
		gravity,
		storeysM: { [datum]: datum, [firstStorey]: cellM },
		solids: [
			...cutSolids,
			...bodies
				.filter(({ id }) => !measured.has(id))
				.map(({ id, patches }) => ({
					body: id,
					facesM: patches.map(({ inset }) => inset)
				}))
		],
		operations: (layout.inserts ?? []).map((insert) => ({
			...insert,
			id: readStudyInsertId(insert.guest),
			kind: 'insert-intent'
		})),
		bear: readStudyBearings(bearing, bodies, occupancy)
	};
}
