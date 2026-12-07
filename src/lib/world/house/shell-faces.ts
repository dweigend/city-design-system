import { bodyDefaults } from '../../../config/house';
import {
	distance,
	interpolation,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { PlaceableObject } from '../../core/object';
import { readLoopCenter } from '../../domain/address-space';
import { readShellParts, type ShellGeometry } from '../../domain/module-body';

export type ShellMaterial = Readonly<{
	faces: readonly (readonly Vec3[])[];
	pieces: readonly (readonly (readonly Vec3[])[])[];
}>;

/** Closes a convex piece between two rings with corresponding vertices. */
function closeRings(outer: readonly Vec3[], inner: readonly Vec3[]) {
	return [
		outer,
		inner.toReversed(),
		...outer.map((point, index) => {
			const next = (index + 1) % outer.length;
			return [outer[next], point, inner[index], inner[next]];
		})
	];
}

export function readSurveyedShell({ parts }: PlaceableObject, thicknessM: number): ShellMaterial {
	// Mesh vertices are XYZ triples and each triangle occupies three consecutive indices.
	const stride = /* Exact arithmetic: three coordinates and triangle corners. */ 3;
	const boxTriangles = /* Exact arithmetic: six box faces with two triangles each. */ 12;
	const pieces: ShellMaterial['pieces'][number][] = [];
	const faces = parts.flatMap(({ slot, shape }) => {
		if (shape.kind !== 'mesh') throw new TypeError('Expected a surveyed shell mesh');
		const triangles = Array.from({ length: shape.indices.length / stride }, (_, triangle) =>
			shape.indices.slice(triangle * stride, (triangle + 1) * stride).map((vertex): Vec3 => {
				const coordinate = vertex * stride;
				return [
					shape.positions[coordinate],
					shape.positions[coordinate + 1],
					shape.positions[coordinate + 2]
				];
			})
		);
		if (slot === 'membrane') {
			for (const triangle of triangles) {
				const offset = scaled(unitVector(readLoopAreaVector(triangle)), -thicknessM);
				pieces.push(
					closeRings(
						triangle,
						triangle.map((point) => sum(point, offset))
					)
				);
			}
		} else {
			// Each band and cuff spans two grips and the stock generator emits closed boxes in order.
			for (let start = 0; start < triangles.length; start += boxTriangles)
				pieces.push(triangles.slice(start, start + boxTriangles));
		}
		return triangles;
	});
	return { faces, pieces };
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

export function readPlateShell(shell: ShellGeometry, perforated: boolean): ShellMaterial {
	const pieces: ShellMaterial['pieces'][number][] = [];
	const faces = shell.pieces.flatMap((piece) => {
		const { kind, facesM } = piece;
		const exposed = facesM.filter(({ exposed }) => exposed);
		if (!perforated || kind !== 'plate') {
			pieces.push(...readShellParts({ ...shell, pieces: [piece] }));
			return exposed.map(({ outerM }) => outerM);
		}
		const outer = exposed.find(({ face }) => face === 'outer')?.outerM;
		const inner = exposed.find(({ face }) => face === 'inner')?.outerM;
		if (!outer || !inner) throw new RangeError('Perforation needs both plate skins');
		const outerHole = openingRing(outer);
		const innerHole = openingRing(inner);
		const innerCorners = outer.map((point) => matchCorner(point, inner));
		const matched = outerHole.map((point) => matchCorner(point, innerHole));
		const surround = surroundOpening(outer, outerHole);
		const inside = surroundOpening(innerCorners, matched);
		pieces.push(...surround.map((face, index) => closeRings(face, inside[index])));
		return [
			...exposed
				.filter(({ outerM }) => outerM !== outer && outerM !== inner)
				.map(({ outerM }) => outerM),
			...surround,
			...surroundOpening(inner, innerHole),
			...surroundOpening(outerHole.toReversed(), matched.toReversed())
		];
	});
	return { faces, pieces };
}
