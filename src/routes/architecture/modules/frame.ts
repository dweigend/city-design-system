import type { Vec3 } from '../../../lib/core/geometry';
import type { CityLattice } from '../../../lib/domain/city-volume';
import { createMemberGraph } from '../../../lib/domain/structure';
import { createCityStructure } from '../../../lib/world/city-structure';
import { defaults } from '../../../config/module-study';
import type { CellRef } from './address';
import type { Site } from './site';
import { cellLoads, pairKey, pointKey, type StructuralSystem } from './systems';

const cityStructures = new WeakMap<CityLattice, ReturnType<typeof createCityStructure>>();

function readCityStructure(lattice: CityLattice) {
	let found = cityStructures.get(lattice);
	if (!found) {
		found = createCityStructure(lattice, 0, defaults.studyStoreyHeightM);
		cityStructures.set(lattice, found);
	}
	return found;
}

/** Lowest lattice joints of a cell: where its module rests on the frame. */
function floorJoints(site: Site, cell: CellRef) {
	const positions = new Map(site.lattice.nodes.map(({ id, position }) => [id, position]));
	const joints = site.space.jointsOf(cell).filter((joint) => positions.has(joint));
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
		for (const cell of occupancy.keys()) {
			const plan = space.planOf(cell);
			top.set(plan, Math.max(top.get(plan) ?? 0, space.levelOf(cell)));
		}
		const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
		const kept = lattice.solids.filter(({ bay }) => {
			const { planCellId, level } = bays.get(bay) ?? { planCellId: '', level: Infinity };
			return level <= (top.get(planCellId) ?? -1);
		});
		const pairs = new Set(
			kept.flatMap(({ faces }) =>
				faces.flatMap((face) => face.map((a, i) => pairKey(a, face[(i + 1) % face.length])))
			)
		);
		const rims = new Set(
			bodies.flatMap(({ patches }) =>
				patches.flatMap(({ loop }) =>
					loop.map((a, i) => pairKey(pointKey(a), pointKey(loop[(i + 1) % loop.length])))
				)
			)
		);
		const { graph } = readCityStructure(lattice);
		const positions = new Map(graph.joints.map(({ id, position }) => [id, position]));
		const members = graph.members
			.filter(({ from, to }) => pairs.has(pairKey(from, to)))
			.map((member) => {
				const rim = rims.has(
					pairKey(
						pointKey(positions.get(member.from) as Vec3),
						pointKey(positions.get(member.to) as Vec3)
					)
				);
				const primary = member.role === 'column' || rim;
				return { ...member, primary, section: primary ? 'heavy' : 'light' };
			});
		const used = new Set(members.flatMap(({ from, to }) => [from, to]));
		return {
			joints: graph.joints.filter(({ id }) => used.has(id)),
			members,
			cellJoints: new Map([...occupancy.keys()].map((cell) => [cell, floorJoints(site, cell)]))
		};
	},
	resolve(layout) {
		const graph = createMemberGraph({ joints: layout.joints, members: layout.members });
		return { graph, loads: cellLoads(layout) };
	}
};
