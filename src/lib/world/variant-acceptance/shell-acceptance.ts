import { readStudyBearings, readSupportJoints } from './study-bearings';
import type { Vec3 } from '../../core/geometry';
import type { BodyModelGeometry } from '../architecture-graph';
import type { AcceptanceInput } from './types';
import {
	readShellStudy,
	shellStudyBody as shellId,
	type ShellStudyParams
} from '../architecture-studies';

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
		storeysM: { [datum]: datum },
		frames: [{ ...frame, version: 'body-model/1' }],
		solids: [
			...bodies.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.shellSolids ?? []),
			...(geometry.spanSolids ?? [])
		],
		operations: [{ id: shellId, kind: 'shell', body: shellId, core: shell.core }],
		bear: readStudyBearings(bearing, bodies, occupancy, [
			[shellId, legs.map(({ id }) => `${id}/seat`)],
			...legs.map(readSupportJoints)
		])
	};
}
