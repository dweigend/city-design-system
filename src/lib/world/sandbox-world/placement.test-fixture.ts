import { required } from '../../core/invariant';
import { createWorldReference, encodeKey } from '../../core/ref';
import { example } from './example';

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
	const host = legacyHost;
	const edit = world.place('house/courtyard-neutral', host, { height: 10.5, complexity: 0 });
	const document = world.createDocument([edit]);
	const record = required(document.readPlacement(host), 'stock house');
	const placed = world.resolveHouse(record);
	if (placed?.status !== 'placed') throw new Error('Expected a fitted stock house');
	return { world, town, host, edit, document, record, placed, lower, upper };
}
