import {
	bounds,
	displacement,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodePair } from '../../core/ref';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { bayAddresses, type BayRings } from './bay-addresses';
import type { StructuralColumn } from './columns';
import { cornerReader, type LatticePoint } from './foundation';
import type { CityLattice } from './frame';
import { cleanFaces, prismFaces, type LatticeSolid } from './solid';
import { readPlanRings } from './spatial-plan';
import { readJointScope, spatialJoints } from './spatial-joints';
import { spatialCells, spatialSources, type SpatialLatticeVariant } from './spatial-source';
import { clipPolyhedron, faceNormal, type Plane } from './spatial-polyhedron';
import { joinSmallFragments } from './spatial-fragments';
import { closeSpatialPieces, type SpatialPiece } from './spatial-collapse';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;

function bayPieces({ bottom, top }: BayRings, rings: readonly (readonly number[])[]) {
	return rings.flatMap((indices, part) => {
		const floor = indices.map((i) => bottom[i]);
		const ceiling = indices.map((i) => top[i]);
		return floor.every((point, i) => point.id === ceiling[i].id)
			? []
			: [{ part, bottom: floor, top: ceiling }];
	});
}

function readPlane(loop: readonly LatticePoint[], normalize: (p: Vec3) => Vec3): Plane {
	const points = loop.map(({ position }) => normalize(position));
	return { origin: points[0], normal: unitVector(faceNormal(points)) };
}

function isGround(point: Vec3, { origin, normal }: Plane) {
	return Math.abs(dotProduct(normal, displacement(origin, point))) <= tolerance;
}

export function createSpatialLattice(
	columns: readonly StructuralColumn[],
	datumZ: number,
	variant: SpatialLatticeVariant,
	levelHeightM: number,
	seed: number
): CityLattice {
	const source = spatialSources[variant];
	const pitch = levelHeightM * source.pitchLevels;
	const datum: Vec3 = /* Exact arithmetic: world XY origin and Z datum. */ [0, 0, datumZ];
	const normalize = (point: Vec3) => scaled(displacement(datum, point), 1 / pitch);
	const joints = spatialJoints((point) => sum(datum, scaled(point, pitch)), 1 / source.pitchLevels);
	const candidates = spatialCells(source, seed);
	const byPlan = new Map(columns.map((column) => [column.planCellId, column]));
	const pieces: SpatialPiece[] = [];
	let rings: readonly (readonly number[])[] = [];
	let groundPlanes: readonly Plane[] = [];
	let jointScope: ReturnType<typeof readJointScope>;
	const addresses = bayAddresses(
		columns,
		datumZ,
		cornerReader(datumZ, levelHeightM),
		levelHeightM,
		(bay, first) => {
			if (first) {
				const plan = bay.id.slice(0, bay.id.lastIndexOf('/level/'));
				jointScope = readJointScope(required(byPlan.get(plan), 'spatial column'), normalize);
				rings = readPlanRings(bay, normalize);
				groundPlanes = rings.map((indices) =>
					readPlane(
						indices.map((i) => bay.bottom[i]),
						normalize
					)
				);
			}
			for (const { part, bottom, top } of bayPieces(bay, rings)) {
				const planes = cleanFaces(prismFaces(bottom, top)).map((loop) =>
					readPlane(loop, normalize)
				);
				const extent = required(
					bounds([...bottom, ...top].map(({ position }) => normalize(position))),
					'bay bounds'
				);
				for (const { id, faces } of candidates(extent)) {
					const clipped = planes.reduce((shell, plane) => clipPolyhedron(shell, plane), faces);
					if (!clipped.length) continue;
					const loops = cleanFaces(
						clipped.map((loop) =>
							loop.map((point) =>
								joints.intern(point, isGround(point, groundPlanes[part]), jointScope(point))
							)
						)
					);
					pieces.push({ id: `${bay.id}/${variant}/${part}/${id}`, bay: bay.id, faces: loops });
				}
			}
		}
	);
	const solids = [...Map.groupBy(closeSpatialPieces(pieces), ({ bay }) => bay).values()].flatMap(
		(bay) =>
			joinSmallFragments(bay, (id) => required(joints.nodes.get(id), 'spatial joint').position)
	);
	const usedJoints = new Set(solids.flatMap(({ faces }) => faces.flat()));
	return Object.freeze({
		...addresses,
		datumZ,
		levelHeightM,
		solids: Object.freeze(solids),
		nodes: Object.freeze(
			[...joints.nodes.values()].flatMap(({ id, position, groundContact }) =>
				usedJoints.has(id)
					? [Object.freeze({ id, position, ...(groundContact && { groundContact }) })]
					: []
			)
		),
		edges: Object.freeze(readEdges(solids))
	});
}

function readEdges(solids: readonly LatticeSolid[]): CityLattice['edges'] {
	const edges = new Map<string, CityLattice['edges'][number]>();
	for (const { faces } of solids)
		for (const face of faces)
			for (const [i, a] of face.entries()) {
				const b = face[(i + 1) % face.length];
				const [from, to] = a < b ? [a, b] : [b, a];
				const id = encodePair(from, to);
				if (!edges.has(id)) edges.set(id, Object.freeze({ id, from, to }));
			}
	return [...edges.values()];
}
