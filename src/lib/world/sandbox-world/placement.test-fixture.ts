import { required } from '../../core/invariant';
import { createHouseCourt, readHousePartRefs } from '../../domain/house-court';
import { readParcelSpace } from '../city-site';
import { example } from './example';

export function placeableHouse() {
	const { world, parcels } = example();
	const document = world.createDocument();
	for (const { id, publicUse } of parcels) {
		if (publicUse) continue;
		const host = { kind: 'parcel', id } as const;
		const edit = world.place('house/courtyard-neutral', host);
		document.apply([edit]);
		const record = required(document.readPlacement(host), 'initial placement');
		const placed = world.resolveHouse(record);
		if (placed?.status === 'placed')
			return { world, document, host, edit, record, placed, parcels };
		document.undo();
	}
	throw new Error('Expected a buildable town house');
}

export function legacyWallBands() {
	const { world, town } = example();
	for (const { id, publicUse } of world.holdings.parcels) {
		if (publicUse) continue;
		const host = { kind: 'parcel', id } as const;
		const resolved = world.resolveHost(host);
		if (resolved.kind !== 'parcel' || !('site' in resolved)) continue;
		const { space } = readParcelSpace(resolved.site);
		if (!space || space.datumIndex !== 3 || space.storeyCount < 2) continue;
		const edit = world.place('house/courtyard-neutral', host, { height: 10.5, complexity: 0 });
		const document = world.createDocument([edit]);
		const record = required(document.readPlacement(host), 'stock house');
		const placed = world.resolveHouse(record);
		if (placed?.status !== 'placed') continue;
		const legacy = createHouseCourt(space, { ...placed.document.inputs, seed: record.seed });
		const refs = readHousePartRefs(legacy, world.world.id);
		const lower = refs.find(({ partId }) => partId.endsWith('/envelope/datum/3'));
		const upper = refs.find(({ partId }) => partId === lower?.partId.replace(/3$/, '4'));
		if (lower && upper) return { world, town, host, edit, document, record, placed, lower, upper };
	}
	throw new Error('Expected two authentic legacy walls on one cell, at datums 3 and 4');
}
