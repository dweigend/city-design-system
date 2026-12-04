import { expect, test } from 'bun:test';
import type { Vec2 } from '../../../lib/core/geometry';
import type { CellSide, FineCell } from '../../../lib/domain/cell-space';
import { parcelShapes } from '../../../lib/scene/architecture-projection';
import { defaults } from '../../../config/module-study';
import { createModuleObject } from './parts';
import { pickBay } from './pick';
import { readCellLine, readSketchOccupancy } from './sketch';
import {
	bayKey,
	createModuleGrid,
	readConnectors,
	readGrowthBays,
	readModules,
	toggleModule
} from './study';

const { parcel } = parcelShapes.rectangle;
const edge = (key: string): CellSide => ({ neighbour: null, edge: key, frontage: false });
const across = (neighbour: string): CellSide => ({ neighbour, edge: null, frontage: false });

function cell(
	id: string,
	ring: readonly Vec2[],
	ids: readonly string[],
	sides: readonly CellSide[]
) {
	return { id, parent: id, corner: '', ear: null, quad: ring, cornerIds: ids, sides } as FineCell;
}

/** Three bays in a row; the seam between A and B is split by a collinear corner `m`. */
function splitRow() {
	const cells = [
		cell(
			'a',
			[
				[0, 0],
				[4, 0],
				[4, 2],
				[4, 4],
				[0, 4]
			],
			['a0', 'a1', 'm', 'a2', 'a3'],
			[edge('s'), across('b'), across('b'), edge('n'), edge('w')]
		),
		cell(
			'b',
			[
				[4, 0],
				[8, 0],
				[8, 4],
				[4, 4],
				[4, 2]
			],
			['a1', 'b1', 'b2', 'a2', 'm'],
			[edge('s'), across('c'), edge('n'), across('a'), across('a')]
		),
		cell(
			'c',
			[
				[8, 0],
				[12, 0],
				[12, 4],
				[8, 4]
			],
			['b1', 'c1', 'c2', 'b2'],
			[edge('s'), edge('e'), edge('n'), across('b')]
		)
	];
	const base = createModuleGrid(parcel, defaults.frameStoreys);
	return {
		...base,
		space: { ...base.space, cells },
		cells: new Map(cells.map((entry) => [entry.id, entry]))
	};
}

function inside(point: Vec2, ring: readonly Vec2[]) {
	return ring.every(([ax, ay], i) => {
		const [bx, by] = ring[(i + 1) % ring.length];
		return (bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax) >= -1e-9;
	});
}

test('a seam split by a collinear corner still has an opposite side', () => {
	const grid = splitRow();
	const occupied = new Set([
		bayKey({ cellId: 'a', storey: 0 }),
		bayKey({ cellId: 'c', storey: 0 })
	]);
	const gangways = readConnectors(grid, occupied).filter(({ kind }) => kind === 'gangway');
	expect(gangways.map(({ cellId }) => cellId)).toEqual(['b']);
	expect(readCellLine(grid.space)).toEqual(['a', 'b', 'c']);
});

test('a slanted click through the gap beside a growth bay picks nothing', () => {
	const grid = createModuleGrid(parcel, defaults.frameStoreys);
	const occupied = readSketchOccupancy(grid);
	const line = readCellLine(grid.space);
	const top = { cellId: line[2], storey: defaults.frameStoreys };
	expect(readGrowthBays(grid, occupied).map(bayKey)).toContain(bayKey(top));
	const ring = grid.cells.get(line[2])?.quad ?? [];
	const centre = ring.reduce<Vec2>(
		([x, y], [u, v]) => [x + u / ring.length, y + v / ring.length],
		[0, 0]
	);
	const [x, y] = ring[0].map((value, axis) => centre[axis] + (value - centre[axis]) * 0.97);
	const ray = { origin: [x, y, 100], direction: [0.001, 0.001, -1] } as const;
	expect(pickBay(grid, occupied, ray)).toBeUndefined();
});

test('reset on a low frame places only supported modules', () => {
	for (const frame of [1, 2]) {
		const grid = createModuleGrid(parcel, frame);
		const modules = readModules(grid, readSketchOccupancy(grid));
		expect(modules.length).toBeGreaterThan(0);
		expect(modules.filter(({ supported }) => !supported)).toEqual([]);
	}
});

test('a module outside the storey range is rejected', () => {
	const grid = createModuleGrid(parcel, defaults.frameStoreys);
	const [first] = grid.space.cells;
	for (const storey of [-1, 0.5, grid.space.storeyCount])
		expect(() => toggleModule(grid, new Set(), { cellId: first.id, storey })).toThrow(RangeError);
});

test('the gangway ends flush at the edges of its own bay', () => {
	const grid = createModuleGrid(parcel, defaults.frameStoreys);
	const occupied = readSketchOccupancy(grid);
	const connectors = readConnectors(grid, occupied);
	const object = createModuleObject(grid, {
		parcel,
		modules: readModules(grid, occupied),
		growth: [],
		connectors
	});
	const [gangway] = connectors.filter(({ kind }) => kind === 'gangway');
	const part = object.parts.find(({ slot }) => slot === 'gangway');
	const ring = grid.cells.get(gangway.cellId)?.quad ?? [];
	expect(part?.shape.kind === 'prism' && part.shape.polygon.every((p) => inside(p, ring))).toBe(
		true
	);
});
