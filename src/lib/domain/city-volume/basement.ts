import { readLoopAreaVector, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey, encodePair } from '../../core/ref';
import { planEdgeId } from '../terrain-grid';
import { bayId, capId, sideId, type LatticeBay } from './bay-addresses';
import { readLevelMatch, type LatticePoint } from './foundation';
import type { CityLattice } from './frame';
import { prismFaces, type LatticeSolid } from './solid';

// An extension of the exposed floor boundary, with the original joints as its ceiling.
// This keeps the construction grammar and seeded spatial cells above grade intact.
export function addBasementBand(lattice: CityLattice): CityLattice {
	const { datumZ, levelHeightM } = lattice;
	const floorZ = datumZ - levelHeightM;
	if (!(floorZ < datumZ)) throw new RangeError('Basement floor must be below the datum');
	const level = /* Exact arithmetic: the storey immediately below level zero. */ -1;
	const originalNodes = new Map(lattice.nodes.map((node) => [node.id, node]));
	const originalBays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const originalCorners = new Map(lattice.bayCorners.map((node) => [node.id, node]));
	const originalFaces = new Map(lattice.faces.map((face) => [face.id, face]));
	const joints = new Map<string, LatticePoint>();
	const faces = new Map<string, CityLattice['faces'][number]>();
	const edges = new Map(lattice.edges.map((edge) => [edge.id, edge]));
	const cells = new Map<string, LatticeBay>();
	const solids: LatticeSolid[] = [];

	function lower({ id, position: [x, y] }: LatticePoint) {
		let joint = joints.get(id);
		if (!joint) {
			joint = Object.freeze({
				id: encodeKey(['basement', id]),
				position: Object.freeze([x, y, floorZ] as Vec3),
				groundContact: true
			});
			joints.set(id, joint);
		}
		return joint.id;
	}

	function extendBay(bay: LatticeBay) {
		const { planCellId, planCorners, floorFace: ceilingFace } = bay;
		const id = bayId(planCellId, level);
		const top = required(originalFaces.get(ceilingFace), 'ground bay floor').corners;
		const bottom = top.map((joint) =>
			lower(required(originalCorners.get(joint), 'ground bay corner'))
		);
		const floorFace = capId(planCellId, level);
		faces.set(floorFace, Object.freeze({ id: floorFace, corners: Object.freeze(bottom) }));
		const sideFaces = planCorners.map((start, i) => {
			const j = (i + 1) % planCorners.length;
			const end = planCorners[j];
			const face = sideId(planEdgeId(start, end), level);
			const [a, b] = start < end ? [i, j] : [j, i];
			if (!faces.has(face))
				faces.set(
					face,
					Object.freeze({
						id: face,
						corners: Object.freeze([bottom[a], bottom[b], top[b], top[a]])
					})
				);
			return face;
		});
		cells.set(
			id,
			Object.freeze({
				id,
				level,
				floorFace,
				ceilingFace,
				sideFaces: Object.freeze(sideFaces),
				planCellId,
				planCorners
			})
		);
	}

	for (const source of lattice.solids) {
		const bay = required(originalBays.get(source.bay), 'basement source bay');
		if (bay.level !== 0) continue;
		for (const [index, loop] of source.faces.entries()) {
			const points = loop.map((key) => required(originalNodes.get(key), 'basement ceiling joint'));
			if (
				!points.every(({ position }) => readLevelMatch(position[2], datumZ, levelHeightM)) ||
				readLoopAreaVector(points.map(({ position }) => position))[2] >= 0
			)
				continue;

			const id = encodeKey(['basement', source.id, index]);
			const ceiling = loop.toReversed();
			const boundary = Object.freeze(
				prismFaces(points.toReversed().map(lower), ceiling).map((face) => Object.freeze(face))
			);
			for (const corners of boundary) {
				for (const [i, a] of corners.entries()) {
					const b = corners[(i + 1) % corners.length];
					const [from, to] = a < b ? [a, b] : [b, a];
					const edgeId = encodePair(from, to);
					if (!edges.has(edgeId)) edges.set(edgeId, Object.freeze({ id: edgeId, from, to }));
				}
			}
			solids.push(
				Object.freeze({
					id,
					bay: bayId(bay.planCellId, level),
					faces: boundary,
					planCells: source.planCells
				})
			);
		}
	}
	const basementNodes = [...joints.values()];
	const solidsByBay = new Set(solids.map(({ bay }) => bay));
	for (const bay of lattice.cells) {
		if (bay.level === 0 && solidsByBay.has(bayId(bay.planCellId, level))) extendBay(bay);
	}
	return Object.freeze({
		...lattice,
		...(cells.size > 0 && { basementLevel: level }),
		cells: Object.freeze([...lattice.cells, ...cells.values()]),
		faces: Object.freeze([...lattice.faces, ...faces.values()]),
		bayCorners: Object.freeze([
			...new Map([
				...lattice.bayCorners.map((node) => [node.id, node] as const),
				...[...joints.keys()].map(
					(id) =>
						[
							id,
							required(originalNodes.get(id) ?? originalCorners.get(id), 'basement source joint')
						] as const
				),
				...[...joints.values()].map((node) => [node.id, node] as const)
			]).values()
		]),
		nodes: Object.freeze([...lattice.nodes, ...basementNodes]),
		edges: Object.freeze([...edges.values()]),
		solids: Object.freeze([...lattice.solids, ...solids])
	});
}
