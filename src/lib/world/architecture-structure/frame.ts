import type { Vec3 } from '../../core/geometry';
import { readLatticeBay, type CityLattice } from '../../domain/city-volume';
import { createMemberGraph } from '../../domain/structure';
import { createCityStructure } from '../city-structure';
import { defaults } from '../../../config/architecture-structure';
import { readBayCells, type CellRef } from '../../domain/address-space';
import { cellLoads, pairKey, type StructuralSystem, type StructureSite } from './systems';

const cityStructures = new WeakMap<CityLattice, ReturnType<typeof createCityStructure>>();

function readCityStructure(lattice: CityLattice) {
	let found = cityStructures.get(lattice);
	if (!found) {
		found = createCityStructure(lattice, lattice.datumZ, lattice.levelHeightM);
		cityStructures.set(lattice, found);
	}
	return found;
}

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

/** Frame: the lattice members of every plan column holding a module, from the ground up to
 * its highest module (interpretation `frame`). Columns and module rims are primary (FORM-6);
 * ground joints are pinned feet (FORM-8). Modules rest on the joints under their cells. */
export const frame: StructuralSystem = {
	id: 'frame',
	layout({ site, occupancy, bodies }) {
		const { lattice, space } = site;
		const top = new Map<string, number>();
		for (const id of occupancy.keys()) {
			const cell = space.cell(id);
			if (!cell) continue;
			for (const plan of cell.planCells)
				top.set(plan, Math.max(top.get(plan) ?? -Infinity, cell.level));
		}
		const memberIds = new Set<string>();
		for (const { id, planCellId, level } of lattice.cells) {
			if (level > (top.get(planCellId) ?? -Infinity)) continue;
			const bayCells = readBayCells(space, id);
			const retainedJoints = new Set<string>();
			const excludedJoints = new Set<string>();
			for (const cell of bayCells) {
				const retained = cell.planCells.every((plan) => cell.level <= (top.get(plan) ?? -Infinity));
				for (const joint of cell.joints) (retained ? retainedJoints : excludedJoints).add(joint);
			}
			for (const member of readLatticeBay(lattice, id).members) {
				const crossesExcluded =
					(excludedJoints.has(member.from) && !retainedJoints.has(member.from)) ||
					(excludedJoints.has(member.to) && !retainedJoints.has(member.to));
				if (!crossesExcluded) memberIds.add(member.id);
			}
		}
		const rims = new Set(
			bodies.flatMap(({ patches }) =>
				patches.flatMap(({ vertices }) =>
					vertices.map((a, i) => pairKey(a, vertices[(i + 1) % vertices.length]))
				)
			)
		);
		const { graph } = readCityStructure(lattice);
		const members = graph.members
			.filter(({ id }) => memberIds.has(id))
			.map((member) => {
				const rim = rims.has(pairKey(member.from, member.to));
				const primary = member.role === 'column' || rim;
				return { ...member, primary, section: primary ? 'heavy' : 'light' };
			});
		const used = new Set(members.flatMap(({ from, to }) => [from, to]));
		const positions = new Map(lattice.nodes.map(({ id, position }) => [id, position]));
		return {
			joints: graph.joints.filter(({ id }) => used.has(id)),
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
