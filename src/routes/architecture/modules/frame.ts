import type { Vec3 } from '../../../lib/core/geometry';
import type { CityLattice } from '../../../lib/domain/city-volume';
import { createMemberGraph } from '../../../lib/domain/structure';
import { createCityStructure } from '../../../lib/world/city-structure';
import { defaults } from '../../../config/module-study';
import type { CellRef } from '../../../lib/domain/address-space';
import type { Site } from './study-site';
import { cellLoads, pairKey, type StructuralSystem } from './systems';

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
function floorJoints(site: Site, positions: ReadonlyMap<string, Vec3>, cell: CellRef) {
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
			for (const plan of cell.planCells) top.set(plan, Math.max(top.get(plan) ?? -1, cell.level));
		}
		const kept = lattice.solids.filter(({ id }) => {
			const cell = space.cell(id);
			return cell?.planCells.some((plan) => cell.level <= (top.get(plan) ?? -1));
		});
		const pairs = new Set(
			kept.flatMap(({ faces }) =>
				faces.flatMap((face) => face.map((a, i) => pairKey(a, face[(i + 1) % face.length])))
			)
		);
		const rims = new Set(
			bodies.flatMap(({ patches }) =>
				patches.flatMap(({ vertices }) =>
					vertices.map((a, i) => pairKey(a, vertices[(i + 1) % vertices.length]))
				)
			)
		);
		const { graph } = readCityStructure(lattice);
		const members = graph.members
			.filter(({ from, to }) => pairs.has(pairKey(from, to)))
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
