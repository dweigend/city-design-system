import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { createWorldReference, encodeKey } from '../../core/ref';
import { readStoreyElevation } from '../../domain/cell-space';
import { readCityColumns } from '../../domain/city-volume';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid
} from '../../world/city-site';
import { createSandboxWorld } from '../../world/sandbox-world';
import { readModelSurface, shapeArrays } from '../surface';
import { createSandboxProjection } from './index';

// Captured from sandbox/4 for the default valley. Both walls belong to the same strip cell.
const legacyHost = {
	kind: 'parcel',
	id: '["[\\"face/base/-1,-1/base/-1,-2/base/-2,-1/split/base/-1,-1\\"]",[0,0]]'
} as const;
const legacyCellId =
	'%5B%22%5B%5C%22face%2Fbase%2F-1%2C-1%2Fbase%2F-1%2C-2%2Fbase%2F-2%2C-1%2Fsplit%2Fbase%2F-1%2C-1%5C%22%5D%22%2C%5B0%2C0%5D%5D/strip/[0,0]';
const legacyWorldId = '["city-plan/1",1201,"organic",60,[0,0],-1.5707963267948966,["valley",1201]]';
const legacyHouseId = 'house/' + legacyHost.id;
const lower = {
	ref: createWorldReference(
		legacyWorldId,
		'house-part',
		encodeKey([legacyHouseId, legacyCellId + '/envelope/datum/3'])
	)
};
const upper = {
	ref: createWorldReference(
		legacyWorldId,
		'house-part',
		encodeKey([legacyHouseId, legacyCellId + '/envelope/datum/4'])
	)
};

test('two sandbox/4 wall finishes paint distinct levels of one cell after sandbox/5 reload', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	const columns = new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, layout.seed)).map((column) => [
			column.planCellId,
			column
		])
	);
	const world = createSandboxWorld(site, layout, columns);
	const host = legacyHost;
	const edit = world.place('house/courtyard-neutral', host, { height: 10.5, complexity: 0 });
	const document = world.createDocument([edit]);
	const record = required(document.readPlacement(host), 'stock house');
	const placed = world.resolveHouse(record);
	if (placed?.status !== 'placed') throw new Error('Expected a fitted stock house');
	const finishes = [
		{ ref: lower.ref, family: 'cork', tone: 'pink' },
		{ ref: upper.ref, family: 'board', tone: 'blue' }
	] as const;
	const oldSave = JSON.parse(document.serialize());
	oldSave.format = 'sandbox/4';
	oldSave.world.registryRevision = 'city-assets/4';
	oldSave.stock[0].assetId = 'house/court-neutral';
	oldSave.stock[0].finishOverrides = finishes;

	const upgraded = world.restore(JSON.stringify(oldSave)).serialize();
	const saved = JSON.parse(upgraded);
	expect(saved).toMatchObject({
		format: 'sandbox/5',
		world: { registryRevision: 'city-assets/5' },
		stock: [{ assetId: edit.assetId }]
	});
	const reloaded = world.restore(upgraded);
	const placement = required(reloaded.readPlacement(host), 'restored house');
	const rebuilt = world.resolveHouse(placement);
	if (rebuilt?.status !== 'placed') throw new Error('Expected the reloaded house build');

	const projection = createSandboxProjection(site, layout, world.holdings);
	const detail = { level: 'near', budget: 0, tone: 'white' } as const;
	const drawing = projection.projectParcelHouse(rebuilt, placement, detail);
	const canonicalFinishes = required(placement.finishOverrides, 'canonical wall finishes');
	expect(saved.stock[0].finishOverrides).toEqual(canonicalFinishes);
	expect(canonicalFinishes).toHaveLength(2);
	for (const [storey, finish] of canonicalFinishes.entries()) {
		const partId = JSON.parse(finish.ref.key)[1];
		expect(partId).toMatch(new RegExp(`^bodies/prism-\\d+/wall/datum/${3 + storey}$`));
		expect(finish).toMatchObject({ family: finishes[storey].family, tone: finishes[storey].tone });
		const target = world.resolveReference(finish.ref, reloaded);
		if (target.status !== 'resolved' || !('partId' in target.value))
			throw new Error('Expected the migrated wall reference');
		const id = JSON.stringify([placement.id, target.value.partId]);
		const wall = required(
			drawing.find((part) => part.id === id),
			'painted wall band'
		);
		const { positions } = shapeArrays(wall.shape);
		const elevations = Array.from(positions).filter((_, index) => index % 3 === 2);
		expect(wall.color).toBe(readModelSurface(finish, 'normal').color);
		expect(Math.min(...elevations)).toBeCloseTo(readStoreyElevation(placed.space, storey));
		expect(Math.max(...elevations)).toBeCloseTo(readStoreyElevation(placed.space, storey + 1));
	}
});
