import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readStoreyElevation } from '../../domain/cell-space';
import { readCityColumns } from '../../domain/city-volume';
import { createHouseCourt, readHousePartRefs } from '../../domain/house-court';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readParcelSpace
} from '../../world/city-site';
import { createSandboxWorld } from '../../world/sandbox-world';
import { readModelSurface, shapeArrays } from '../surface';
import { createSandboxProjection } from './index';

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
	const parcel = required(
		world.holdings.parcels.find(({ id, publicUse }) => {
			if (publicUse) return false;
			const host = world.resolveHost({ kind: 'parcel', id });
			const space = host.kind === 'parcel' && 'site' in host && readParcelSpace(host.site).space;
			return space && space.datumIndex === 3 && space.storeyCount >= 2;
		}),
		'parcel with datums 3 and 4'
	);
	const host = { kind: 'parcel', id: parcel.id } as const;
	const edit = world.place('house/courtyard-neutral', host, { height: 10.5, complexity: 0 });
	const document = world.createDocument([edit]);
	const record = required(document.readPlacement(host), 'stock house');
	const placed = world.resolveHouse(record);
	if (placed?.status !== 'placed') throw new Error('Expected a fitted stock house');
	const legacy = createHouseCourt(placed.space, { ...placed.document.inputs, seed: record.seed });
	const refs = readHousePartRefs(legacy, world.world.id);
	const lower = required(
		refs.find(({ partId }) => partId.endsWith('/envelope/datum/3')),
		'datum 3 wall'
	);
	const upper = required(
		refs.find(({ partId }) => partId === lower.partId.replace(/3$/, '4')),
		'datum 4 wall'
	);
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
	const reloaded = world.restore(upgraded);
	const placement = required(reloaded.readPlacement(host), 'restored house');
	const rebuilt = world.resolveHouse(placement);
	if (rebuilt?.status !== 'placed') throw new Error('Expected the reloaded house build');

	const projection = createSandboxProjection(site, layout, world.holdings);
	const detail = { level: 'near', budget: 0, tone: 'white' } as const;
	const drawing = projection.projectParcelHouse(rebuilt, placement, detail);
	for (const [storey, finish] of finishes.entries()) {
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
