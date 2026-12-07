import { dotProduct, type Vec3 } from '../../core/geometry';
import { readLevelMatch, readLatticeBay, type CityLattice } from '../../domain/city-volume';
import { createMemberGraph, type StructuralMember } from '../../domain/structure';
import { readLatticeMemberRole } from '../city-structure';
import { defaults } from '../../../config/architecture-structure';
import { readBayCells } from '../../domain/address-space';
import { required } from '../../core/invariant';
import type { ModuleBody } from '../../domain/module-body';
import {
	floorJoints,
	readBodyMembers,
	readFloatingCells,
	readLatticeIndex,
	type LatticeIndex
} from './occupied';
import { hasDatumFloor, readGroundedFreeBodies } from './physical-ground';
import { readFittedFrame, readFrameFittings } from './frame-fittings';
import { cellLoads, pairKey, type StructuralSystem, type StructureSite } from './systems';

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
		const fromGrade = readLevelMatch(a[2], datumZ, levelHeightM);
		const toGrade = readLevelMatch(b[2], datumZ, levelHeightM);
		if (fromGrade && toGrade && deckMembers.has(id)) {
			addDeckNeighbor(from, to);
			addDeckNeighbor(to, from);
		} else if (fromGrade && readLevelMatch(b[2], below, levelHeightM)) {
			gradeJoints.add(from);
			columns.add(id);
		} else if (toGrade && readLevelMatch(a[2], below, levelHeightM)) {
			gradeJoints.add(to);
			columns.add(id);
		}
	}
	// Set iteration also visits each newly reached deck joint.
	for (const joint of gradeJoints)
		for (const neighbor of deck.get(joint) ?? []) gradeJoints.add(neighbor);
	return { gradeJoints, columns };
}

/** Highest floating level and roof elevation per plan column, and the plans with an occupied
 * basement. A shared cell raises only the column of its own bay, never every column it touches. */
function readFrameColumns(
	site: StructureSite['site'],
	index: LatticeIndex,
	occupancy: StructureSite['occupancy']
) {
	const top = new Map<string, number>();
	const roof = new Map<string, number>();
	for (const cell of readFloatingCells(site, index, occupancy)) {
		const height = Math.max(
			...cell.joints.map((joint) => required(index.positions.get(joint), 'cell joint')[2])
		);
		for (const plan of cell.planCells.length === 1
			? cell.planCells
			: [cell.bay.slice(0, cell.bay.lastIndexOf('/level/'))]) {
			top.set(plan, Math.max(top.get(plan) ?? -Infinity, cell.level));
			roof.set(plan, Math.max(roof.get(plan) ?? -Infinity, height));
		}
	}
	const deckPlans = new Set<string>();
	for (const id of occupancy.keys()) {
		const cell = site.space.cell(id);
		if (cell && cell.level === site.lattice.basementLevel)
			for (const plan of cell.planCells) deckPlans.add(plan);
	}
	return { top, roof, deckPlans };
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

/** Frame members follow the occupied lattice (FORM-8): every occupied cell keeps the edges of its
 * own solid, a fully occupied bay also keeps its braces and hubs, and only floating cells hang
 * from the frame bays of their column, up to their roof. */
function readFrameMembers(
	site: StructureSite['site'],
	index: LatticeIndex,
	occupancy: StructureSite['occupancy']
) {
	const { top, roof, deckPlans } = readFrameColumns(site, index, occupancy);
	const z = (joint: string) => required(index.positions.get(joint), 'member joint')[2];
	const memberIds = new Set<string>();
	const deckMembers = new Set<string>();
	const add = (id: string, plan: string, level: number) => {
		memberIds.add(id);
		if (level === 0 && deckPlans.has(plan)) deckMembers.add(id);
	};
	for (const { id, planCellId, level } of site.lattice.cells)
		if (level <= (top.get(planCellId) ?? -Infinity) && level !== site.lattice.basementLevel)
			for (const { id: member, from, to } of readUpperMembers(site, id, top)) {
				// A support bay never rises above the roof of the cell it carries.
				const ceiling = roof.get(planCellId) ?? Infinity;
				if (z(from) <= ceiling && z(to) <= ceiling) add(member, planCellId, level);
			}
	for (const { id, plan, level } of readBodyMembers(site, index, occupancy)) add(id, plan, level);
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

function readPhysicalBodyJoints(
	{ site, bodies }: StructureSite,
	joints: ReturnType<typeof readSelectedFrame>['joints']
) {
	const available = new Map(joints.map(({ id, position }) => [id, position[2]]));
	const bodyJoints = new Map<string, readonly string[]>();
	for (const body of bodies) {
		const { id, cells, physical } = body;
		if (physical?.free !== 'ground' || !cells.length || !hasDatumFloor(body, site.lattice.datumZ))
			continue;
		const seats = new Set(
			cells.flatMap((cell) => {
				const cellJoints = site.space.cell(cell)?.joints ?? [];
				const top = Math.max(...cellJoints.map((joint) => available.get(joint) ?? -Infinity));
				return cellJoints.filter(
					(joint) =>
						(available.get(joint) ?? -Infinity) >= top - defaults.levelToleranceM &&
						available.has(joint)
				);
			})
		);
		if (seats.size) bodyJoints.set(id, [...seats]);
	}
	return bodyJoints;
}

/** Frame: the lattice members of the occupied cells, plus the frame bays of every plan column
 * beneath a floating module (interpretation `frame`). Body creases and the columns that stand free
 * of a flat facade are primary (FORM-6);
 * ground joints are pinned feet (FORM-8). Modules rest on the joints under their cells. */
export const frame: StructuralSystem = {
	id: 'frame',
	layout(input) {
		const { site, bodies } = input;
		const { fittings, occupancy } = readFrameFittings(input);
		const { lattice } = site;
		const index = readLatticeIndex(lattice);
		const { memberIds, deckMembers, hasBasement } = readFrameMembers(site, index, occupancy);
		const edges = readBodyEdges(bodies);
		// Module loads and rim classification come from occupancy. Only the occupied frame is needed.
		const { joints, members: selected } = readSelectedFrame(lattice, memberIds);
		const bodyJoints = readPhysicalBodyJoints(input, joints);
		const freeGround = readGroundedFreeBodies({
			...input,
			bodies: bodies.filter(({ id }) => !bodyJoints.has(id))
		});
		const { positions } = index;
		const underpinned = hasBasement
			? readUnderpinning(lattice, positions, selected, deckMembers)
			: undefined;
		const members = selected.map((member) => {
			const role = underpinned?.columns.has(member.id) ? 'column' : member.role;
			const primary = isPrimary({ ...member, role }, edges);
			return { ...member, role, primary, section: primary ? 'heavy' : 'light' };
		});
		return readFittedFrame(
			input,
			{
				joints: [
					...joints.map((joint) => {
						if (!underpinned?.gradeJoints.has(joint.id)) return joint;
						// Clipping roundoff must not tilt horizontal routes across the deck.
						const [x, y] = joint.position;
						return { ...joint, position: [x, y, lattice.datumZ] as Vec3, support: 'free' as const };
					}),
					...freeGround.flatMap(({ joint, ground }) => [joint, ground])
				],
				members: [...members, ...freeGround.map(({ member }) => member)],
				...(bodyJoints.size && { bodyJoints }),
				...(freeGround.length && {
					freeBodyFootings: freeGround.flatMap(({ footings }) => footings),
					foundedJoints: freeGround.map(({ ground }) => ground.id)
				}),
				cellJoints: new Map(
					[...input.occupancy.keys()].map((cell) => [cell, floorJoints(site, positions, cell)])
				)
			},
			fittings
		);
	},
	resolve(layout) {
		const graph = createMemberGraph({ joints: layout.joints, members: layout.members });
		return {
			graph,
			loads: cellLoads(layout),
			...(layout.transfers && { transfers: layout.transfers })
		};
	}
};
