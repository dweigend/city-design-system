import type { AcceptanceInput } from './types';
import { readSinkStudy, readStudyInsertId, type SinkStudyParams } from '../architecture-graph';
import { sinkCellM as cellM } from '../architecture-graph';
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
		storeysM: { 0: datum, 1: cellM },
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
		bear: {
			graph: bearing.graph,
			bodyJoints: Object.fromEntries(
				bodies.map(({ id }) => [
					id,
					[
						...new Set(
							[...occupancy].flatMap(([cell, body]) =>
								body === id ? (bearing.layout.cellJoints.get(cell) ?? []) : []
							)
						)
					]
				])
			),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
