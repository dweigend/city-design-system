import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { createHouseCourt, readHousePartRefs } from '../../domain/house-court';
import { familyNames } from '../../domain/material';
import { placeableHouse } from './placement.test-fixture';

test('a sandbox/4 save keeps stock, override and redo tail through sandbox/5', () => {
	const { world, host, edit, placed } = placeableHouse();
	const document = world.createDocument([edit]);
	const stock = required(document.readPlacement(host), 'stock house');
	const oldHouse = createHouseCourt(placed.space, { ...placed.document.inputs, seed: stock.seed });
	const wall = required(
		readHousePartRefs(oldHouse, world.world.id).find(({ partId }) =>
			partId.includes('/envelope/datum/')
		),
		'legacy wall address'
	);
	const finish = { ref: wall.ref, family: familyNames[1] };
	const taller = { ...stock.params, height: Number(stock.params.height) + 1 };
	document.apply([
		{ kind: 'replace', id: stock.id, params: stock.params, finishOverrides: [finish] }
	]);
	document.apply([{ kind: 'replace', id: stock.id, params: taller }]);
	document.undo();

	const legacy = JSON.parse(document.serialize());
	legacy.format = 'sandbox/4';
	legacy.world.registryRevision = 'city-assets/4';
	legacy.stock[0].assetId = 'house/court-neutral';
	const save = world.restore(JSON.stringify(legacy)).serialize();
	expect(JSON.parse(save)).toMatchObject({
		format: 'sandbox/5',
		position: 1,
		stock: [{ assetId: edit.assetId }]
	});

	const reloaded = world.restore(save);
	expect(reloaded.readHistory()).toMatchObject({ strokes: 2, position: 1 });
	expect(reloaded.readPlacement(host)).toMatchObject({
		id: stock.id,
		assetId: edit.assetId,
		seed: stock.seed,
		params: stock.params,
		finishOverrides: [finish]
	});
	expect(world.resolveReference(wall.ref, reloaded)).toMatchObject({
		status: 'resolved',
		value: { partId: expect.stringMatching(/^bodies\/prism-\d+\//) }
	});
	reloaded.redo();
	const redone = required(reloaded.readPlacement(host), 'redone house');
	expect(redone).toMatchObject({ id: stock.id, params: taller, finishOverrides: [finish] });
	expect(world.resolveHouse(redone)).toMatchObject({ status: 'placed', id: placed.id });
});
