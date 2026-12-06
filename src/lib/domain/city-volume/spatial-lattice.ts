import {
	bounds,
	displacement,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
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
import { joinSmallFragments, joinSourceFragments } from './spatial-fragments';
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
	candidates: ReturnType<typeof spatialCells>,
	scopeByPlan?: ReadonlyMap<string, string>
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
	const joints = spatialJoints((point) => {
		const [x, y, z] = sum(datum, scaled(point, pitch));
		const level = Math.round(point[2] * source.pitchLevels);
		// Adjacent floor edges must be exactly horizontal for gravity routing.
		const onLevel =
			Math.abs(point[2] - level / source.pitchLevels) <= spatialLatticeConfig.intersectionTolerance;
		return [x, y, onLevel ? datumZ + level * levelHeightM : z];
	}, source.pitchLevels);
	const byPlan = new Map(columns.map((column) => [column.planCellId, column]));
	const pieces: SpatialPiece[] = [];
	const faceAreas = new WeakMap<readonly Vec3[], boolean>();
	let rings: readonly (readonly number[])[] = [];
	let groundPlanes: readonly Plane[] = [];
	let jointScope: ReturnType<typeof readJointScope>;
	let plan: string;
	const addresses = bayAddresses(
		columns,
		datumZ,
		cornerReader(datumZ, levelHeightM),
		levelHeightM,
		(bay, first) => {
			if (first) {
				plan = bay.id.slice(0, bay.id.lastIndexOf('/level/'));
				jointScope = readJointScope(required(byPlan.get(plan), 'spatial column'), normalize);
				rings = readPlanRings(bay);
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
					pieces.push({
						id: `${bay.id}/${variant}/${part}/${cell.id}`,
						bay: bay.id,
						plan,
						level: bay.level,
						source: cell.id,
						faces: loops
					});
				}
			}
		}
	);
	const joint = (id: string) => required(joints.nodes.get(id), 'spatial joint');
	const measured = closeSpatialPieces(pieces);
	const closed = closeFragments(measured, variant, joint, scopeByPlan);
	const solids = closed.map(({ solid }) => solid);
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

function closeFragments(
	measured: ReturnType<typeof closeSpatialPieces>,
	variant: SpatialLatticeVariant,
	joint: Parameters<typeof joinSmallFragments>[1],
	scopeByPlan?: ReadonlyMap<string, string>
) {
	// BCC cuts can recover exact facets even when a seam crosses a sub-liter piece.
	if (scopeByPlan && variant === 'bcc')
		return joinSmallFragments(joinSourceFragments(measured, scopeByPlan, joint), joint);

	// Absorb near-tangent Voronoi cuts locally before a rejoined cell can retain
	// a paper-thin spur along a storey or parcel boundary.
	const cleaned = [...Map.groupBy(measured, ({ solid }) => solid.bay).values()].flatMap((group) =>
		joinSmallFragments(group, joint)
	);
	return scopeByPlan ? joinSourceFragments(cleaned, scopeByPlan, joint) : cleaned;
}

function readEdges(solids: readonly LatticeSolid[]): CityLattice['edges'] {
	const edges: CityLattice['edges'][number][] = [];
	const endpoints = new Map<string, Set<string>>();
	const encodePair = createStringPairEncoder();
	for (const { faces } of solids)
		for (const face of faces)
			for (let i = 0; i < face.length; i++) {
				const a = face[i];
				const b = face[(i + 1) % face.length];
				const forward = a < b;
				const from = forward ? a : b;
				const to = forward ? b : a;
				let seen = endpoints.get(from);
				if (!seen) endpoints.set(from, (seen = new Set()));
				if (seen.has(to)) continue;
				seen.add(to);
				edges.push(Object.freeze({ id: encodePair(from, to), from, to }));
			}
	return edges;
}
