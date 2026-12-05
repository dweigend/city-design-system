import { encodeKey } from '../../core/ref';
import { readModuleBodies } from '../../domain/module-body';
import type { AcceptanceInput } from './types';
import { readGangwayRaised, readFrameStudy, type FrameStudyParams } from '../architecture-graph';
import { frameLevels as levels, frameStoreyM as storeyM } from '../architecture-graph';
const one = /* Exact arithmetic: lowest storey and loop step. */ 1;
const two = /* Exact arithmetic: second adjoining volume. */ 2;
export function generate(seed: number, params: FrameStudyParams): AcceptanceInput {
	const {
		geometry,
		occupancy,
		bearing,
		gravity,
		bodies,
		connections,
		choices,
		frames,
		revision,
		addressed,
		layout
	} = readFrameStudy(seed, params);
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
	for (const { spec, fit } of connections.filter(readGangwayRaised)) {
		for (const end of ['from', 'to'] as const) {
			const id = encodeKey([spec.id, 'bearing', end]);
			const joint = `${id}/seat`;
			const underside = Math.min(...fit[end].map((point) => point[2]));
			const part = geometry.gangwayEndBearings?.find((part) => part.id === id);
			if (
				part?.shape.kind !== 'prism' ||
				part.shape.top !== underside ||
				!bearing.loads.some((load) => load.joint === joint) ||
				bearing.graph.joints.find((entry) => entry.id === joint)?.position[2] !== underside ||
				gravity.unsupported.includes(joint)
			)
				throw new RangeError(`Gangway ${spec.id} has no founded ${end} seat on its deck`);
		}
	}
	const nominal = new Map(
		readModuleBodies({ ...addressed, rights: addressed.rights ?? [] }, occupancy).map((body) => [
			body.id,
			body
		])
	);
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
		operations: layout.placements.map(({ body, frame }) => ({
			id: frame,
			kind: 'frame',
			frame,
			source: nominal.get(body)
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
