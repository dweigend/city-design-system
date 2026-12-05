import type { Vec3 } from '../../core/geometry';
import type { BodyModelGeometry } from '../architecture-graph';
import type { AcceptanceInput } from './types';
import {
	readShellStudy,
	shellStudyBody as shellId,
	type ShellStudyParams
} from '../architecture-graph';

const datum = /* Exact arithmetic: origin of the level site. */ 0;

/** The inner shell outline in world metres at plate height, for tests and drawings. */
export function readShellOutline(geometry: BodyModelGeometry): Vec3[] {
	return geometry.faces
		.filter(
			({ parent, id }) =>
				parent === shellId && id.face.endsWith('/inner') && id.face.startsWith('plate/')
		)
		.map(({ outerM }) => outerM[0]);
}

/** Supplies the shell, its cores, legs and foundation paths to variant acceptance. */
export function generate(seed: number, params: ShellStudyParams): AcceptanceInput {
	const { geometry, bearing, gravity, bodies, occupancy, frame, revision, shell } = readShellStudy(
		seed,
		params
	);
	const legs = geometry.links.filter(({ role }) => role === 'support');
	return {
		geometry,
		revision,
		gravity,
		storeysM: { 0: datum },
		frames: [{ ...frame, version: 'body-model/1' }],
		solids: [
			...bodies.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.shellSolids ?? []),
			...(geometry.spanSolids ?? [])
		],
		operations: [{ id: shellId, kind: 'shell', body: shellId, core: shell.core }],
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
				[shellId, legs.map(({ id }) => `${id}/seat`)] as const,
				...legs.map(({ id }) => [id, [`${id}/seat`, `${id}/foot`]] as const)
			]),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
