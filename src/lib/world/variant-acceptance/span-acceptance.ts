import type { AcceptanceInput } from './types';
import { readSpanStudy, type SpanStudyParams } from '../architecture-graph';
const datum = /* Exact arithmetic: grade in metres. */ 0;
/** Generates the measured seeded span ensemble, including the deliberate blocking case. */
export function generate(seed: number, params: SpanStudyParams): AcceptanceInput {
	const { geometry, bearing, gravity, bodies, occupancy, frames, revision, mode } = readSpanStudy(
		seed,
		params
	);
	const spans = geometry.spanBearings ?? [];
	const rejection = geometry.spanRejections?.[0]?.reason;
	if (
		mode !== 'off' &&
		(params.blocked
			? spans.length || !rejection?.startsWith('Span clearance blocked by blocker')
			: spans.length !== 1)
	)
		throw new RangeError(rejection ?? 'Expected span result is missing');
	const supports = geometry.links.filter(({ role }) => role === 'support');
	const cut = geometry.sinkSolids ?? [];
	const cutBodies = new Set(cut.map(({ body }) => body));
	const landingDatums = geometry.openings.map(({ rimM }) =>
		Math.min(...rimM.map((point) => point[2]))
	);
	return {
		geometry,
		revision,
		gravity,
		storeysM: [datum, ...new Set(landingDatums)].reduce<Record<number, number>>((levels, z, i) => {
			levels[i] = z;
			return levels;
		}, {}),
		hostBoundaries: bodies.flatMap(({ id, patches }) =>
			patches.map(({ id: face, inset }) => ({ face: { body: id, face }, outerM: inset }))
		),
		frames: frames.map((frame) => ({ ...frame, version: 'body-model/1' })),
		solids: [
			...cut,
			...bodies
				.filter(({ id }) => !cutBodies.has(id))
				.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.spanSolids ?? [])
		],
		operations: spans.map(({ id, axis, bearings }) => ({
			id,
			kind: 'span',
			body: id,
			axis,
			bearings
		})),
		walkablePorts: geometry.openings.map(({ id, host }) => ({
			port: { module: host.body, socket: host.face },
			target: { door: id }
		})),
		bear: {
			graph: bearing.graph,
			bodyJoints: Object.fromEntries<readonly string[]>([
				...bodies.map(
					({ id }) =>
						[
							id,
							[
								...new Set(
									[...occupancy].flatMap(([cell, body]) =>
										body === id ? (bearing.layout.cellJoints.get(cell) ?? []) : []
									)
								)
							]
						] as const
				),
				...spans.map(({ id, bearings }) => [id, bearings.map(({ joint }) => joint)] as const),
				...supports.map(({ id }) => [id, [`${id}/seat`, `${id}/foot`]] as const)
			]),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
