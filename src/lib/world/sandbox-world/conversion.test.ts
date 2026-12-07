import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readStoreyElevation } from '../../domain/cell-space';
import { legacyWallBands } from './placement.test-fixture';

test('a sandbox/4 save keeps stock, override and redo tail through sandbox/5', () => {
	const { world, host, edit, placed, document, record: stock, lower, upper } = legacyWallBands();
	const finishes = [
		{ ref: lower.ref, family: 'cork', tone: 'pink' },
		{ ref: upper.ref, family: 'board', tone: 'white' }
	] as const;
	const taller = { ...stock.params, height: Number(stock.params.height) + 1 };
	document.apply([
		{ kind: 'replace', id: stock.id, params: stock.params, finishOverrides: finishes }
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
		finishOverrides: finishes
	});
	for (const [storey, { ref }] of finishes.entries())
		expect(world.resolveReference(ref, reloaded)).toMatchObject({
			status: 'resolved',
			value: {
				partId: expect.stringMatching(/^bodies\/prism-\d+\//),
				band: {
					datumIndex: placed.space.datumIndex + storey,
					bottomZ: readStoreyElevation(placed.space, storey),
					topZ: readStoreyElevation(placed.space, storey + 1)
				}
			}
		});
	reloaded.redo();
	const redone = required(reloaded.readPlacement(host), 'redone house');
	expect(redone).toMatchObject({ id: stock.id, params: taller, finishOverrides: finishes });
	expect(world.resolveHouse(redone)).toMatchObject({ status: 'placed', id: placed.id });
});
