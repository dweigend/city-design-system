import { expect, test } from 'bun:test';
import { createArchitectureSite, readBlockSite } from '../architecture-site';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	type HouseDocument,
	type SceneDocument
} from './index';

const west = {
	id: 'west',
	ring: [
		[0, 0],
		[5, 0],
		[5, 4],
		[0, 4]
	]
} as const;
const east = {
	id: 'east',
	ring: [
		[5, 0],
		[10, 0],
		[10, 4],
		[5, 4]
	]
} as const;

const westHouse: HouseDocument = {
	version: 'house/1',
	id: 'house-1',
	seed: 7,
	variation: 0,
	site: { kind: 'parcel', cells: ['west'] },
	typology: 'row',
	style: 'neutral',
	structure: 'stack',
	inputs: { width: 5, height: 6, complexity: 0 },
	slots: {},
	addedPartCountsByType: {},
	parts: []
};
const eastHouse: HouseDocument = {
	...westHouse,
	id: 'house-2',
	site: { kind: 'parcel', cells: ['east'] }
};
const scene: SceneDocument = {
	version: 'scene/1',
	seed: 7,
	highestHouseNumber: 2,
	houses: [westHouse, eastHouse]
};

test('two parcel houses share one polygon block space and read neighbor faces from documents', () => {
	const result = createArchitectureSite(
		{ kind: 'polygon', polygons: [west, east], levels: 2, rights: [['west', 'east']] },
		'box',
		{ datumZ: 0, levelHeightM: 3 }
	);
	if (!result.ok) throw new RangeError(result.message);
	const options = { block: result.value, engineRevision: 'example/2' };
	const westContext = createHouseBuildContext(scene, westHouse.id, options);
	const eastContext = createHouseBuildContext(scene, eastHouse.id, options);
	expect(westContext.engineRevision).toBe('example/2');
	expect(westContext.addressSpace).toBe(eastContext.addressSpace);
	expect(westContext.rights).toEqual([['west', 'east']]);
	expect(readBlockSite(result.value, ['west', 'east']).edges).toHaveLength(6);
	expect(westContext.siteCells).toEqual(['west/level/0', 'west/level/1']);
	expect(westContext.neighborFaces).toContainEqual({
		house: eastHouse.id,
		from: [5, 4],
		to: [5, 0],
		baseZ: 0,
		topZ: 6
	});
	const westWithGrid = createEditedHouse(westHouse, {
		action: 'add-part',
		part: { kind: 'frame', options: { type: 'grid', on: 'base-1' } }
	});
	const westStack = buildHouse(westWithGrid, westContext);
	const westFrame = buildHouse({ ...westWithGrid, structure: 'frame' }, westContext);
	for (const westBuild of [westStack, westFrame]) {
		expect(westBuild.geometry.bodies[0]?.footprintM).toEqual(west.ring);
		expect(westBuild.checks.unsupportedBodies).toEqual([]);
		expect(westBuild.checks.forceBalance.conserved).toBe(true);
	}
	expect(westFrame.geometry.frameBars.length).toBeLessThan(westStack.geometry.frameBars.length);
	const movedEast: HouseDocument = {
		...eastHouse,
		site: { kind: 'polygon', at: [20, 10], footprint: east.ring, rotate: Math.PI }
	};
	const moved = createHouseBuildContext(
		{ ...scene, houses: [westHouse, movedEast] },
		westHouse.id,
		options
	);
	expect(moved.neighborFaces[0].from[0]).toBeCloseTo(15);
	expect(moved.neighborFaces[0].from[1]).toBeCloseTo(10);
	const freeHouse: HouseDocument = { ...movedEast, site: { ...movedEast.site, align: false } };
	const isolated = createHouseBuildContext(
		{ ...scene, houses: [westHouse, freeHouse] },
		freeHouse.id,
		options
	);
	expect(isolated.neighborFaces).toEqual([]);
	expect(isolated.blockSpace).toBe(westContext.addressSpace);
	expect(isolated.addressSpace.cells.length).toBeGreaterThan(0);
});

test('a free house uses the house engine revision and one polygon plan cell', () => {
	const polygonHouse: HouseDocument = {
		...westHouse,
		site: { kind: 'polygon', footprint: west.ring, align: { neighbors: false } }
	};
	const context = createHouseBuildContext(
		{ ...scene, houses: [polygonHouse, eastHouse] },
		polygonHouse.id,
		{
			sizing: { datumZ: 2, levelHeightM: 3 }
		}
	);
	expect(context.engineRevision).toBe('house-engine/1');
	expect(context.siteCells).toEqual(['house-1/level/0', 'house-1/level/1']);
	expect(context.lattice.datumZ).toBe(2);
	expect(context.neighborFaces).toEqual([]);
});
