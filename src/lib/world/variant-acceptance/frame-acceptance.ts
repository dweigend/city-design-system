import type { AcceptanceInput } from './types';
import { readFrameStudy, type FrameStudyParams } from '../architecture-graph';
import { frameLevels as levels, frameStoreyM as storeyM } from '../architecture-graph';
const one = /* Exact arithmetic: lowest storey and loop step. */ 1;
const two = /* Exact arithmetic: second adjoining volume. */ 2;
export function generate(seed: number, params: FrameStudyParams): AcceptanceInput {
	const { geometry, occupancy, bearing, gravity, bodies, connections, choices, frames, revision } =
		readFrameStudy(seed, params);
	for (const [index, { id }] of choices.slice(1).entries()) {
		const previous = choices[index].id;
		if (
			!connections.some(
				({ spec }) =>
					spec.kind === 'gangway' &&
					spec.ends.some(({ module }) => module === id) &&
					spec.ends.some(({ module }) => module === previous)
			)
		)
			throw new RangeError(
				`Missing fitted gangway between volumes ${index + one} and ${index + two}`
			);
	}
	return {
		geometry,
		revision,
		gravity,
		storeysM: Object.fromEntries(
			Array.from({ length: levels + one }, (_, level) => [level, level * storeyM])
		),
		solids: bodies.map(({ id }) => ({
			body: id,
			facesM: geometry.faces.filter(({ parent }) => parent === id).map(({ outerM }) => outerM)
		})),
		frames: frames.map((frame) => ({ ...frame, version: 'body-model/1' })),
		operations: frames.map(({ frame }) => ({ id: frame, kind: 'frame', frame })),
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
