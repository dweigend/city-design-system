import { bodyDefaults } from '../../../config/house';
import { distance, interpolation, type Vec3 } from '../../core/geometry';
import type { PlaceableObject } from '../../core/object';
import { readLoopCenter } from '../../domain/address-space';
import type { ShellGeometry } from '../../domain/module-body';

export function readShellMeshFaces({ parts }: PlaceableObject) {
	// Mesh vertices are XYZ triples and each triangle occupies three consecutive indices.
	const stride = /* Exact arithmetic: three coordinates and triangle corners. */ 3;
	return parts.flatMap(({ shape }) => {
		if (shape.kind !== 'mesh') throw new TypeError('Expected a surveyed shell mesh');
		return Array.from({ length: shape.indices.length / stride }, (_, triangle) =>
			shape.indices.slice(triangle * stride, (triangle + 1) * stride).map((vertex): Vec3 => {
				const coordinate = vertex * stride;
				return [
					shape.positions[coordinate],
					shape.positions[coordinate + 1],
					shape.positions[coordinate + 2]
				];
			})
		);
	});
}

const openingRing = (ring: readonly Vec3[]) => {
	const center = readLoopCenter(ring);
	return ring.map((point) => interpolation(center, point, bodyDefaults.bodyShellPerforationRatio));
};

function surroundOpening(ring: readonly Vec3[], hole: readonly Vec3[]) {
	return ring.map((point, index) => {
		const next = (index + 1) % ring.length;
		return [point, ring[next], hole[next], hole[index]];
	});
}

function matchCorner(point: Vec3, ring: readonly Vec3[]) {
	return ring.reduce((best, candidate) =>
		distance(point, candidate) < distance(point, best) ? candidate : best
	);
}

export function readPlateFaces({ pieces }: ShellGeometry, { perforated }: { perforated: boolean }) {
	return pieces.flatMap(({ kind, facesM }) => {
		const exposed = facesM.filter(({ exposed }) => exposed);
		if (!perforated || kind !== 'plate') return exposed.map(({ outerM }) => outerM);
		const outer = exposed.find(({ face }) => face === 'outer')?.outerM;
		const inner = exposed.find(({ face }) => face === 'inner')?.outerM;
		if (!outer || !inner) throw new RangeError('Perforation needs both plate skins');
		const outerHole = openingRing(outer);
		const innerHole = openingRing(inner);
		const matched = outerHole.map((point) => matchCorner(point, innerHole));
		return [
			...exposed
				.filter(({ outerM }) => outerM !== outer && outerM !== inner)
				.map(({ outerM }) => outerM),
			...surroundOpening(outer, outerHole),
			...surroundOpening(inner, innerHole),
			...surroundOpening(outerHole.toReversed(), matched.toReversed())
		];
	});
}
