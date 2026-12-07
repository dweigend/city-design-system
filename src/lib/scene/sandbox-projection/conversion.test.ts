import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readCityColumns } from '../../domain/city-volume';
import { createHouseCourt, readHousePartRefs } from '../../domain/house-court';
import {
	createCitySite,
	readCityDistricts,
	readCityGrid,
	citySiteParams
} from '../../world/city-site';
import { createSandboxWorld } from '../../world/sandbox-world';
import { readModelSurface } from '../surface';
import { createSandboxProjection } from './index';

test('a saved sandbox/4 wall finish paints its resolved drawable after sandbox/5 reload', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	const columns = new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, layout.seed)).map((column) => [
			column.planCellId,
			column
		])
	);
	const world = createSandboxWorld(site, layout, columns);
	const parcel = required(
		world.holdings.parcels.find(({ publicUse }) => !publicUse),
		'private parcel'
	);
	const host = { kind: 'parcel', id: parcel.id } as const;
	const draft = world.createDocument([world.place('house/courtyard-neutral', host)]);
	const original = required(draft.readPlacement(host), 'stock placement');
	const house = world.resolveHouse(original);
	if (house?.status !== 'placed') throw new Error('Expected a fitted stock house');

	const legacy = createHouseCourt(house.space, { ...house.document.inputs, seed: original.seed });
	const wall = required(
		readHousePartRefs(legacy, world.world.id).find(({ partId }) =>
			partId.includes('/envelope/datum/')
		),
		'legacy wall'
	);
	const finish = { ref: wall.ref, family: 'cork', tone: 'pink' } as const;
	const oldSave = JSON.parse(draft.serialize());
	oldSave.format = 'sandbox/4';
	oldSave.world.registryRevision = 'city-assets/4';
	oldSave.stock[0].assetId = 'house/court-neutral';
	oldSave.stock[0].finishOverrides = [finish];

	const upgraded = world.restore(JSON.stringify(oldSave)).serialize();
	const reloaded = world.restore(upgraded);
	const placement = required(reloaded.readPlacement(host), 'restored house');
	const rebuilt = world.resolveHouse(placement);
	if (rebuilt?.status !== 'placed') throw new Error('Expected the reloaded house build');
	const target = world.resolveReference(wall.ref, reloaded);
	if (target.status !== 'resolved' || !('partId' in target.value))
		throw new Error('Expected the migrated wall reference');
	const projection = createSandboxProjection(site, layout, world.holdings);
	const detail = { level: 'near', budget: 0, tone: 'white' } as const;
	const id = JSON.stringify([placement.id, target.value.partId]);
	const plain = projection
		.projectParcelHouse(house, original, detail)
		.find((part) => part.id === id);
	const painted = projection
		.projectParcelHouse(rebuilt, placement, detail)
		.find((part) => part.id === id);
	expect(plain?.color).not.toBe(painted?.color);
	expect(painted).toMatchObject({ color: readModelSurface(finish, 'normal').color });
});
