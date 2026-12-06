import { displacement, interpolation, sum, type Vec3 } from '../../core/geometry';
import { createMemberGraph, runGravity } from '../../domain/structure';
import type { BodyModelGeometry, TaggedBodyFace } from '../architecture-graph';
import type { AcceptanceInput, AcceptanceSolid } from './types';

type Box = readonly [number, number, number, number, number, number];
type Side = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';
const sides = ['-x', '+x', '-y', '+y', '-z', '+z'] as const;

export function boxRings([x0, x1, y0, y1, z0, z1]: Box): Record<Side, readonly Vec3[]> {
	const a: Vec3 = [x0, y0, z0];
	const b: Vec3 = [x1, y0, z0];
	const c: Vec3 = [x1, y1, z0];
	const d: Vec3 = [x0, y1, z0];
	const e: Vec3 = [x0, y0, z1];
	const f: Vec3 = [x1, y0, z1];
	const g: Vec3 = [x1, y1, z1];
	const h: Vec3 = [x0, y1, z1];
	return {
		'-x': [a, e, h, d],
		'+x': [b, c, g, f],
		'-y': [a, b, f, e],
		'+y': [d, h, g, c],
		'-z': [a, d, c, b],
		'+z': [e, f, g, h]
	};
}

export const solidBox = (body: string, box: Box): AcceptanceSolid => ({
	body,
	facesM: Object.values(boxRings(box))
});

export function boxFaces(body: string, box: Box): TaggedBodyFace[] {
	const rings = boxRings(box);
	return sides.map((face) => ({
		id: { body, face },
		source: { body, face },
		slot: 'module',
		role: 'exterior',
		parent: body,
		frame: 'world',
		opening: null,
		outerM: rings[face],
		holesM: []
	}));
}

type Opening = BodyModelGeometry['openings'][number];
export function windowOn(id: string, body: string, face: Side, box: Box, group = ''): Opening {
	const rimM = boxRings(box)[face];
	const center = interpolation(rimM[0], rimM[2], 0.5);
	return {
		id,
		host: { body, face },
		kind: 'window',
		rimM,
		group,
		bayAxisM: [center, sum(center, displacement(rimM[0], rimM[1]))]
	};
}

export function specimen(
	faces: readonly TaggedBodyFace[],
	solids: readonly AcceptanceSolid[],
	openings: readonly Opening[],
	recipe: string
): AcceptanceInput {
	const bodies = [...new Set(faces.map(({ parent }) => parent))];
	const bodyJoints = Object.fromEntries(bodies.map((body) => [body, [body]]));
	const joints = bodies.map((id) => ({
		id,
		position: [0, 0, 0] as Vec3,
		support: 'fixed' as const
	}));
	const graph = createMemberGraph({ joints, members: [] });
	return {
		geometry: {
			slots: ['module'],
			faces,
			openings,
			ports: [],
			cutPorts: [],
			links: [],
			datums: [{ body: bodies[0], level: 1, elevationM: 4 }]
		},
		storeysM: { 0: 0, 1: 4 },
		solids,
		operations: [],
		revision: { recipe, config: 'fixture/1' },
		bear: { graph, bodyJoints, foundationJoints: bodies },
		gravity: runGravity(
			graph,
			bodies.map((joint) => ({ joint, forceKN: 1 }))
		)
	};
}
