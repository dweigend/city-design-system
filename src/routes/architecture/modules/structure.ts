import { createCatalog } from '../../../lib/core/catalog';
import type { Vec3 } from '../../../lib/core/geometry';
import type { CityLattice } from '../../../lib/domain/city-volume';
import {
	createMemberGraph,
	runGravity,
	type JointLoad,
	type MemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../../lib/domain/structure';
import { createCityStructure } from '../../../lib/world/city-structure';
import { defaults } from '../../../config/module-study';
import { readLoopCentre, readNeighbours, type CellRef } from './address';
import type { FittedConnection } from './connections';
import { readFacing, type ModuleBody } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './site';

/** The members a structural system lays out for the modules, before connections join in, and
 * the joint that carries the load of each occupied cell. */
export type BearingLayout = Readonly<{
	joints: readonly StructuralJoint[];
	members: readonly StructuralMember[];
	/** Load joints of each occupied cell. */
	cellJoints: ReadonlyMap<CellRef, readonly string[]>;
}>;

/** Module input of a structural system. */
export type StructureSite = Readonly<{
	site: Site;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
}>;

/** A registered way module loads reach the ground (FORM-13). */
export type StructuralSystem = Readonly<{
	id: string;
	layout(site: StructureSite): BearingLayout;
	resolve(
		layout: BearingLayout,
		joints: readonly FittedConnection[],
		site: StructureSite
	): Readonly<{ graph: MemberGraph; loads: readonly JointLoad[] }>;
}>;

const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
const pointKey = (point: Vec3) => point.map((value) => value.toFixed(6)).join(',');

/** Splits the nominal cell load evenly over the load joints of every occupied cell. */
function cellLoads(layout: BearingLayout): JointLoad[] {
	const loads = new Map<string, number>();
	for (const joints of layout.cellJoints.values())
		for (const joint of joints)
			loads.set(joint, (loads.get(joint) ?? 0) + defaults.cellLoadKN / joints.length);
	return [...loads].map(([joint, forceKN]) => ({ joint, forceKN }));
}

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
const frame: StructuralSystem = {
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

const cellJoint = (cell: CellRef) => `cell/${cell}`;

function cellCentre(site: Site, cell: CellRef): Vec3 {
	return readLoopCentre(site.space.boundary(cell).flatMap(({ loop }) => loop));
}

/** Stack: each body bears on the ground or on another body directly below it (interpretation
 * `bearing`). A body is rigid, so one bearing carries all its cells (interpretation `body`).
 * Connections that transfer load join in as members. */
const stack: StructuralSystem = {
	id: 'stack',
	layout({ site, occupancy }) {
		const { space } = site;
		const joints: StructuralJoint[] = [];
		const members = new Map<string, StructuralMember>();
		const link = (from: string, to: string, role: string) =>
			members.set(pairKey(from, to), { id: pairKey(from, to), from, to, role, section: 'heavy' });
		for (const [cell, module] of occupancy) {
			const centre = cellCentre(site, cell);
			joints.push({ id: cellJoint(cell), position: centre, support: 'free' });
			for (const next of readNeighbours(space, cell))
				if (occupancy.get(next) === module)
					link(
						cellJoint(cell),
						cellJoint(next),
						space.levelOf(next) === space.levelOf(cell) ? 'beam' : 'column'
					);
			for (const { across, loop, normal } of space.boundary(cell)) {
				if (readFacing(normal) !== 'floor') continue;
				if (across === null) {
					const ground = `ground/${cell}`;
					joints.push({ id: ground, position: readLoopCentre(loop), support: 'pinned' });
					link(cellJoint(cell), ground, 'column');
				} else if (occupancy.has(across) && occupancy.get(across) !== module)
					link(cellJoint(cell), cellJoint(across), 'column');
			}
		}
		return {
			joints: [...new Map(joints.map((joint) => [joint.id, joint])).values()],
			members: [...members.values()],
			cellJoints: new Map([...occupancy.keys()].map((cell) => [cell, [cellJoint(cell)]]))
		};
	},
	resolve(layout, connections, { bodies }) {
		const cellOf = new Map(
			bodies.flatMap(({ ports }) =>
				ports.map((port) => [JSON.stringify([port.owner, port.socket]), port.role.cell] as const)
			)
		);
		const members = [...layout.members];
		for (const { spec, fit } of connections) {
			if (fit.function !== 'load') continue;
			const [a, b] = spec.ends.map(({ module, socket }) =>
				cellOf.get(JSON.stringify([module, socket]))
			);
			if (a && b)
				members.push({
					id: `link/${spec.id}`,
					from: cellJoint(a),
					to: cellJoint(b),
					role: 'column',
					section: 'heavy'
				});
		}
		const graph = createMemberGraph({ joints: layout.joints, members });
		return { graph, loads: cellLoads(layout) };
	}
};

/** Structural systems on the same layout of modules. */
export const structuralSystems = createCatalog<StructuralSystem>({ rows: [frame, stack] });

/** Lays out and resolves one system, routes the cell loads with `runGravity` and names the
 * modules whose load does not reach a support. */
export function readLoadPath(
	systemId: string,
	site: StructureSite,
	connections: readonly FittedConnection[]
) {
	const system = structuralSystems.get(systemId);
	const layout = system.layout(site);
	const { graph, loads } = system.resolve(layout, connections, site);
	const gravity = runGravity(graph, loads);
	const loose = new Set(gravity.unsupported);
	const unsupported = new Set(
		[...layout.cellJoints].flatMap(([cell, joints]) =>
			joints.some((joint) => loose.has(joint)) ? [site.occupancy.get(cell) as string] : []
		)
	);
	return { system: system.id, graph, loads, gravity, unsupported };
}
