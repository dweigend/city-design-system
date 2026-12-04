import { describe, expect, test } from 'bun:test';
import { readMemberPrimary } from '../../../lib/domain/structure';
import { parcelShapes } from '../../../lib/scene/architecture-projection';
import { defaults, parcelChoices } from '../../../config/module-study';
import { createModuleObject } from './parts';
import { createModuleFrame } from './frame';
import { readCellLine, readSketchOccupancy } from './sketch';
import {
	bayKey,
	createModuleGrid,
	readConnectors,
	readGrowthBays,
	readModules,
	toggleModule,
	type Connector
} from './study';

const kinds = (connectors: readonly Connector[], kind: Connector['kind']) =>
	connectors.filter((connector) => connector.kind === kind);

function sketch(shape: (typeof parcelChoices)[number] = 'rectangle') {
	const { parcel } = parcelShapes[shape];
	const grid = createModuleGrid(parcel, defaults.frameStoreys);
	const occupied = readSketchOccupancy(grid);
	const line = readCellLine(grid.space);
	return { parcel, grid, occupied, line };
}

test('the starting state reproduces the sketch: two columns, one gangway, one run', () => {
	const { grid, occupied, line } = sketch();
	const modules = readModules(grid, occupied);
	const columns = Map.groupBy(modules, ({ cellId }) => cellId);
	expect([...columns.values()].filter((stack) => stack.length >= 2)).toHaveLength(2);
	const connectors = readConnectors(grid, occupied);
	expect(kinds(connectors, 'gangway')).toEqual([
		{ kind: 'gangway', cellId: line[1], storey: 2, sides: expect.any(Array) }
	]);
	const run = kinds(connectors, 'collar');
	expect(run.every(({ storey }) => storey === 1)).toBe(true);
	expect(run).toHaveLength(2);
	expect(modules.every(({ supported }) => supported)).toBe(true);
});

describe.each(parcelChoices)('the same rule on the %s parcel (FORM-9)', (shape) => {
	test('derives connectors and a frame from the occupancy alone', () => {
		const { grid, occupied } = sketch(shape);
		expect(occupied.size).toBeGreaterThan(0);
		const connectors = readConnectors(grid, occupied);
		const slabs = kinds(connectors, 'slab');
		expect(slabs).toHaveLength(occupied.size);
		const frame = createModuleFrame(grid, occupied);
		const feet = frame.joints.filter(({ support }) => support === 'pinned');
		expect(feet.every(({ position }) => position[2] === grid.space.baseZ)).toBe(true);
		const beams = frame.members.filter(({ role }) => role === 'beam');
		const primary = beams.filter((member) => readMemberPrimary(frame, member));
		expect(primary.length).toBeGreaterThan(0);
		expect(primary.length).toBeLessThan(beams.length);
		const object = createModuleObject(grid, {
			parcel: parcelShapes[shape].parcel,
			modules: readModules(grid, occupied),
			growth: readGrowthBays(grid, occupied),
			connectors
		});
		expect(object.parts.filter(({ slot }) => slot === 'module')).toHaveLength(occupied.size);
	});
});

test('growth offers the neighbouring bay on the storey and the bay above', () => {
	const { grid, line } = sketch();
	const start = new Set([bayKey({ cellId: line[2], storey: 0 })]);
	const growth = readGrowthBays(grid, start).map(bayKey);
	expect(growth).toContain(bayKey({ cellId: line[3], storey: 0 }));
	expect(growth).toContain(bayKey({ cellId: line[2], storey: 1 }));
	const grown = toggleModule(grid, start, { cellId: line[3], storey: 0 });
	expect(kinds(readConnectors(grid, grown), 'collar')).toHaveLength(1);
});

test('above the frame a module needs a module below it', () => {
	const { grid, occupied, line } = sketch();
	const top = { cellId: line[0], storey: defaults.frameStoreys };
	const below = { cellId: line[0], storey: defaults.frameStoreys - 1 };
	expect(occupied.has(bayKey(top))).toBe(true);
	const removed = toggleModule(grid, occupied, below);
	const flagged = readModules(grid, removed).filter(({ supported }) => !supported);
	expect(flagged.map(({ key }) => key)).toEqual([bayKey(top)]);
	const loose = { cellId: line[1], storey: defaults.frameStoreys };
	expect(toggleModule(grid, occupied, loose)).toEqual(occupied);
	expect(readGrowthBays(grid, occupied).map(bayKey)).not.toContain(bayKey(loose));
});

test('connectors follow the occupancy: removing the middle stack drops the gangway', () => {
	const { grid, occupied, line } = sketch();
	const without = toggleModule(grid, occupied, { cellId: line[2], storey: 2 });
	expect(kinds(readConnectors(grid, without), 'gangway')).toHaveLength(0);
});
