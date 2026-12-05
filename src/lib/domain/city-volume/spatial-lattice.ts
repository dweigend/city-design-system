import {
	bounds,
	displacement,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import { createStringPairEncoder } from '../../core/ref';
import { bayAddresses, type BayRings } from './bay-addresses';
import type { StructuralColumn } from './columns';
import { cornerReader, type LatticePoint } from './foundation';
import type { CityLattice } from './frame';
import { cleanFaces, prismFaces, type LatticeSolid } from './solid';
import { readPlanRings } from './spatial-plan';
import { readJointScope, spatialJoints } from './spatial-joints';
import { spatialSources, type spatialCells, type SpatialLatticeVariant } from './spatial-source';
import { clipToBay, type Plane } from './spatial-polyhedron';
import { joinSmallFragments } from './spatial-fragments';
import { closeSpatialPieces, type SpatialPiece } from './spatial-collapse';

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
	return { origin: points[0], normal: unitVector(readLoopAreaVector(points)) };
}

export function createSpatialLattice(
	columns: readonly StructuralColumn[],
	datumZ: number,
	variant: SpatialLatticeVariant,
	levelHeightM: number,
	candidates: ReturnType<typeof spatialCells>
): CityLattice {
	const source = spatialSources[variant];
	const pitch = levelHeightM * source.pitchLevels;
	const datum: Vec3 = /* Exact arithmetic: world XY origin and Z datum. */ [0, 0, datumZ];
	const normalized = new WeakMap<Vec3, Vec3>();
	const normalize = (point: Vec3) => {
		let found = normalized.get(point);
		if (!found) {
			found = scaled(displacement(datum, point), 1 / pitch);
			normalized.set(point, found);
		}
		return found;
	};
	const joints = spatialJoints((point) => sum(datum, scaled(point, pitch)), source.pitchLevels);
	const byPlan = new Map(columns.map((column) => [column.planCellId, column]));
	const pieces: SpatialPiece[] = [];
	const faceAreas = new WeakMap<readonly Vec3[], boolean>();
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
				const intern = joints.readBoundary(groundPlanes[part], jointScope, planes);
				for (const cell of candidates(extent)) {
					const clipped = clipToBay(cell.faces, cell.extent, planes, faceAreas);
					if (!clipped.length) continue;
					const loops = cleanFaces(clipped.map((loop) => loop.map(intern)));
					pieces.push({ id: `${bay.id}/${variant}/${part}/${cell.id}`, bay: bay.id, faces: loops });
				}
			}
		}
	);
	const solids = [
		...Map.groupBy(closeSpatialPieces(pieces), ({ solid }) => solid.bay).values()
	].flatMap((bay) =>
		joinSmallFragments(bay, (id) => required(joints.nodes.get(id), 'spatial joint'))
	);
	const usedJoints = new Set<string>();
	for (const { faces } of solids)
		for (const face of faces) for (const id of face) usedJoints.add(id);
	const nodes: CityLattice['nodes'][number][] = [];
	for (const { id, position, groundContact } of joints.nodes.values()) {
		if (usedJoints.has(id))
			nodes.push(Object.freeze({ id, position, ...(groundContact && { groundContact }) }));
	}
	return Object.freeze({
		...addresses,
		datumZ,
		levelHeightM,
		solids: Object.freeze(solids),
		nodes: Object.freeze(nodes),
		edges: Object.freeze(readEdges(solids))
	});
}

function readEdges(solids: readonly LatticeSolid[]): CityLattice['edges'] {
	const edges: CityLattice['edges'][number][] = [];
	const endpoints = new Map<string, Set<string>>();
	const encodePair = createStringPairEncoder();
	for (const { faces } of solids)
		for (const face of faces)
			for (const [i, a] of face.entries()) {
				const b = face[(i + 1) % face.length];
				const [from, to] = a < b ? [a, b] : [b, a];
				let seen = endpoints.get(from);
				if (!seen) endpoints.set(from, (seen = new Set()));
				if (seen.has(to)) continue;
				seen.add(to);
				edges.push(Object.freeze({ id: encodePair(from, to), from, to }));
			}
	return edges;
}
