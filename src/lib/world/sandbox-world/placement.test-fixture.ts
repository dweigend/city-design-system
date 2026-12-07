import { required } from '../../core/invariant';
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
