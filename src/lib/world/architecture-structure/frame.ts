import { dotProduct, type Vec3 } from '../../core/geometry';
import { liesOnLevel, readLatticeBay, type CityLattice } from '../../domain/city-volume';
import { createMemberGraph, type StructuralMember } from '../../domain/structure';
import { readLatticeMemberRole } from '../city-structure';
import { defaults } from '../../../config/architecture-structure';
import { readBayCells, type CellRef } from '../../domain/address-space';
import { required } from '../../core/invariant';
import type { ModuleBody } from '../../domain/module-body';
import { cellLoads, pairKey, type StructuralSystem, type StructureSite } from './systems';

/** Lowest lattice joints of a cell: where its module rests on the frame. */
function floorJoints(
	site: StructureSite['site'],
	positions: ReadonlyMap<string, Vec3>,
	cell: CellRef
) {
	const joints = site.space.cell(cell)?.joints ?? [];
	const low = Math.min(...joints.map((joint) => (positions.get(joint) as Vec3)[2]));
	return joints.filter(
		(joint) => (positions.get(joint) as Vec3)[2] <= low + defaults.levelToleranceM
	);
}

/** The connected cellar deck transfers its grade contacts to the basement feet. */
function readUnderpinning(
	{ datumZ, levelHeightM, basementLevel }: CityLattice,
	positions: ReadonlyMap<string, Vec3>,
	members: readonly StructuralMember[],
	deckMembers: ReadonlySet<string>
) {
	const below = datumZ + (basementLevel ?? 0) * levelHeightM;
	const gradeJoints = new Set<string>();
	const columns = new Set<string>();
	const deck = new Map<string, string[]>();
	const addDeckNeighbor = (from: string, to: string) => {
		const neighbors = deck.get(from);
		if (neighbors) neighbors.push(to);
		else deck.set(from, [to]);
	};
	for (const { id, from, to } of members) {
		const a = positions.get(from);
		const b = positions.get(to);
		if (!a || !b) continue;
		const fromGrade = liesOnLevel(a[2], datumZ, levelHeightM);
		const toGrade = liesOnLevel(b[2], datumZ, levelHeightM);
		if (fromGrade && toGrade && deckMembers.has(id)) {
			addDeckNeighbor(from, to);
			addDeckNeighbor(to, from);
		} else if (fromGrade && liesOnLevel(b[2], below, levelHeightM)) {
			gradeJoints.add(from);
			columns.add(id);
		} else if (toGrade && liesOnLevel(a[2], below, levelHeightM)) {
			gradeJoints.add(to);
			columns.add(id);
		}
	}
	// Set iteration also visits each newly reached deck joint.
	for (const joint of gradeJoints)
		for (const neighbor of deck.get(joint) ?? []) gradeJoints.add(neighbor);
	return { gradeJoints, columns };
}

function readFrameColumns(
	{ space, lattice }: StructureSite['site'],
	occupancy: StructureSite['occupancy']
) {
	const top = new Map<string, number>();
	const deckPlans = new Set<string>();
	for (const id of occupancy.keys()) {
		const cell = space.cell(id);
		if (!cell) continue;
		for (const plan of cell.planCells) {
			top.set(plan, Math.max(top.get(plan) ?? -Infinity, cell.level));
			if (cell.level === lattice.basementLevel) deckPlans.add(plan);
		}
	}
	return { top, deckPlans };
}

function readUpperMembers(
	site: StructureSite['site'],
	bay: string,
	top: ReadonlyMap<string, number>
) {
	const retained = new Set<string>();
	const excluded = new Set<string>();
	for (const cell of readBayCells(site.space, bay)) {
		const inside = cell.planCells.every((plan) => cell.level <= (top.get(plan) ?? -Infinity));
		for (const joint of cell.joints) (inside ? retained : excluded).add(joint);
	}
	const crossesExcluded = (joint: string) => excluded.has(joint) && !retained.has(joint);
	return readLatticeBay(site.lattice, bay).members.filter(
		({ from, to }) => !crossesExcluded(from) && !crossesExcluded(to)
	);
}

function readFrameMembers(site: StructureSite['site'], occupancy: StructureSite['occupancy']) {
	const { top, deckPlans } = readFrameColumns(site, occupancy);
	const memberIds = new Set<string>();
	const deckMembers = new Set<string>();
	for (const { id, planCellId, level } of site.lattice.cells) {
		if (level > (top.get(planCellId) ?? -Infinity)) continue;
		if (level !== site.lattice.basementLevel) {
			const aboveBasement = level === 0 && deckPlans.has(planCellId);
			for (const member of readUpperMembers(site, id, top)) {
				memberIds.add(member.id);
				if (aboveBasement) deckMembers.add(member.id);
			}
			continue;
		}
		// A frame can carry a raised module on grade without excavating an empty basement.
		const rooms = readBayCells(site.space, id).filter((cell) => occupancy.has(cell.id));
		if (!rooms.length) continue;
		const joints = new Set(rooms.flatMap((cell) => cell.joints));
		for (const member of readLatticeBay(site.lattice, id).members)
			if (joints.has(member.from) && joints.has(member.to)) memberIds.add(member.id);
	}
	return { memberIds, deckMembers, hasBasement: deckPlans.size > 0 };
}

function readSelectedFrame(lattice: CityLattice, memberIds: ReadonlySet<string>) {
	const edges = lattice.edges.filter(({ id }) => memberIds.has(id));
	const used = new Set(edges.flatMap(({ from, to }) => [from, to]));
	const nodes = new Map(
		lattice.nodes.filter(({ id }) => used.has(id)).map((node) => [node.id, node])
	);
	return createMemberGraph({
		joints: Array.from(nodes.values(), ({ id, position, groundContact }) => ({
			id,
			position,
			support: groundContact ? 'pinned' : 'free'
		})),
		members: edges.map((edge) => ({
			id: edge.id,
			from: edge.from,
			to: edge.to,
			role: readLatticeMemberRole(
				edge,
				required(nodes.get(edge.from), 'member start'),
				required(nodes.get(edge.to), 'member end')
			),
			section: 'light'
		}))
	});
}

/** Edges of the bodies' outer faces. Creases join two faces at an angle: corners and the rims
 * of roofs and floors. Seams join two coplanar faces: storey lines and bay lines across a flat
 * facade. Seams stay secondary, so a tall shaft reads by its silhouette, not as a barcode of
 * slabs (FORM-6, MAT-6). */
function readBodyEdges(bodies: readonly ModuleBody[]) {
	const creases = new Set<string>();
	const seams = new Set<string>();
	for (const { patches } of bodies) {
		const normals = new Map<string, Vec3>();
		for (const { normal, vertices } of patches)
			for (const [i, a] of vertices.entries()) {
				const edge = pairKey(a, vertices[(i + 1) % vertices.length]);
				const previous = normals.get(edge);
				if (!previous) normals.set(edge, normal);
				else if (dotProduct(previous, normal) < defaults.bodyCreaseCosine) creases.add(edge);
				else seams.add(edge);
			}
	}
	return { creases, seams };
}

/** Creases are primary; so are columns, unless they only divide a flat facade. */
function isPrimary(
	{ from, to, role }: Readonly<{ from: string; to: string; role: string }>,
	{ creases, seams }: ReturnType<typeof readBodyEdges>
) {
	const key = pairKey(from, to);
	return creases.has(key) || (role === 'column' && !seams.has(key));
}

/** Frame: the lattice members of every plan column holding a module, from the ground up to
 * its highest module (interpretation `frame`). Body creases and the columns that stand free of a
 * flat facade are primary (FORM-6);
 * ground joints are pinned feet (FORM-8). Modules rest on the joints under their cells. */
export const frame: StructuralSystem = {
	id: 'frame',
	layout({ site, occupancy, bodies }) {
		const { lattice } = site;
		const { memberIds, deckMembers, hasBasement } = readFrameMembers(site, occupancy);
		const edges = readBodyEdges(bodies);
		// Module loads and rim classification come from occupancy. Only the occupied frame is needed.
		const { joints, members: selected } = readSelectedFrame(lattice, memberIds);
		const positions = new Map(lattice.nodes.map(({ id, position }) => [id, position]));
		const underpinned = hasBasement
			? readUnderpinning(lattice, positions, selected, deckMembers)
			: undefined;
		const members = selected.map((member) => {
			const role = underpinned?.columns.has(member.id) ? 'column' : member.role;
			const primary = isPrimary({ ...member, role }, edges);
			return { ...member, role, primary, section: primary ? 'heavy' : 'light' };
		});
		return {
			joints: joints.map((joint) => {
				if (!underpinned?.gradeJoints.has(joint.id)) return joint;
				// Clipping roundoff must not tilt horizontal routes across the deck.
				const [x, y] = joint.position;
				return { ...joint, position: [x, y, lattice.datumZ] as Vec3, support: 'free' };
			}),
			members,
			cellJoints: new Map(
				[...occupancy.keys()].map((cell) => [cell, floorJoints(site, positions, cell)])
			)
		};
	},
	resolve(layout) {
		const graph = createMemberGraph({ joints: layout.joints, members: layout.members });
		return { graph, loads: cellLoads(layout) };
	}
};
