import type { Vec2 } from '../../../lib/core/geometry';
import { readStoreyElevation, type FineCell } from '../../../lib/domain/cell-space';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../../lib/domain/structure';
import { defaults } from '../../../config/module-study';
import { bayKey, type ModuleGrid } from './study';

function corners(cell: FineCell) {
	return cell.quad.map((position, i) => ({ id: cell.cornerIds[i], position }));
}

function jointId(corner: string, level: number) {
	return JSON.stringify([corner, level]);
}

/** Rim test (interpretation `primaryBeams`): the beam at a level bounds the floor or roof of an
 * occupied bay on either side. */
function rimsModule(cellIds: readonly string[], level: number, occupied: ReadonlySet<string>) {
	return cellIds.some(
		(cellId) =>
			occupied.has(bayKey({ cellId, storey: level })) ||
			occupied.has(bayKey({ cellId, storey: level - 1 }))
	);
}

function frameBuilder(grid: ModuleGrid) {
	const joints = new Map<string, StructuralJoint>();
	const members = new Map<string, StructuralMember>();
	const levelZ = (level: number) => readStoreyElevation(grid.space, level);
	return {
		levelZ,
		joint(corner: string, [x, y]: Vec2, level: number, z = levelZ(level)) {
			const id = jointId(corner, level);
			if (!joints.has(id))
				joints.set(id, { id, position: [x, y, z], support: level ? 'free' : 'pinned' });
			return id;
		},
		member(member: StructuralMember) {
			members.set(member.id, member);
		},
		graph: () => createMemberGraph({ joints: [...joints.values()], members: [...members.values()] })
	};
}

type Builder = ReturnType<typeof frameBuilder>;

/** Columns from the plinth to the frame top at every bay corner; returns the cells along each side. */
function addColumns(grid: ModuleGrid, build: Builder) {
	const edgeCells = new Map<string, string[]>();
	for (const cell of grid.space.cells) {
		const ring = corners(cell);
		for (const [i, { id, position }] of ring.entries()) {
			for (let level = 0; level < grid.frameStoreys; level++) {
				const from = build.joint(id, position, level);
				const to = build.joint(id, position, level + 1);
				build.member({ id: `column/${from}`, from, to, role: 'column', section: 'heavy' });
			}
			const edge = JSON.stringify([id, ring[(i + 1) % ring.length].id].sort());
			edgeCells.set(edge, [...(edgeCells.get(edge) ?? []), cell.id]);
		}
	}
	return edgeCells;
}

function addBeams(
	grid: ModuleGrid,
	build: Builder,
	edgeCells: ReadonlyMap<string, readonly string[]>,
	occupied: ReadonlySet<string>
) {
	const positions = new Map(
		grid.space.cells.flatMap((cell) => corners(cell).map((c) => [c.id, c.position]))
	);
	for (const [edge, cellIds] of edgeCells) {
		const [a, b] = JSON.parse(edge) as [string, string];
		for (let level = 1; level <= grid.frameStoreys; level++) {
			const from = build.joint(a, positions.get(a) as Vec2, level);
			const to = build.joint(b, positions.get(b) as Vec2, level);
			const primary = cellIds.length < 2 || rimsModule(cellIds, level, occupied);
			const id = `beam/${JSON.stringify([edge, level])}`;
			build.member({ id, from, to, role: 'beam', section: primary ? 'heavy' : 'light' });
		}
	}
}

function addGrowthStubs(grid: ModuleGrid, build: Builder, occupied: ReadonlySet<string>) {
	const { frameStoreys } = grid;
	const top = build.levelZ(frameStoreys) + defaults.growthStubM;
	for (const cell of grid.space.cells) {
		if (!occupied.has(bayKey({ cellId: cell.id, storey: frameStoreys - 1 }))) continue;
		for (const { id, position } of corners(cell)) {
			const from = jointId(id, frameStoreys);
			const to = build.joint(id, position, frameStoreys + 1, top);
			build.member({ id: `stub/${from}`, from, to, role: 'column', section: 'light' });
		}
	}
}

/** The frame as a member graph: a column at every bay corner from the plinth to the frame top,
 * beams along every bay side at each storey level, and a stub over each occupied top bay where
 * the frame can continue upward. Columns, boundary beams and module rims are primary (FORM-6). */
export function createModuleFrame(grid: ModuleGrid, occupied: ReadonlySet<string>) {
	const build = frameBuilder(grid);
	const edgeCells = addColumns(grid, build);
	addBeams(grid, build, edgeCells, occupied);
	addGrowthStubs(grid, build, occupied);
	return build.graph();
}
