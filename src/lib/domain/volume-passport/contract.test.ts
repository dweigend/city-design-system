import { expect, test } from 'bun:test';
import {
	createMaterialLedger,
	createVolumePassportRegister,
	readBuriedRemains,
	readMaterialDeposit,
	readMaterialReserve,
	readMaterialWithdrawal,
	readVolumeMerge,
	readVolumePassport,
	readVolumeRenewal,
	type VolumePassport
} from './index';
import { exampleRemains } from './example';

const occupied = (address: string, cells: string[]): VolumePassport => ({
	...exampleRemains,
	address,
	cells,
	datum: 'above',
	use: 'vacant',
	volumeM3: 3
});
const owner = { ensembleId: 'ward', ownerId: 'new-owner' };

test.each(['horizontal', 'vertical'] as const)(
	'vacant volume merge preserves both histories across a %s face',
	(orientation) => {
		const a = occupied('a', ['a0']);
		const b = occupied('b', ['b0']);
		const register = createVolumePassportRegister([a, b]);
		const result = readVolumeMerge(register, [{ a: 'b0', b: 'a0', orientation }], ['a', 'b'], {
			address: 'joint',
			siteAddress: 'yard',
			owner
		});
		expect(result.orientation).toBe(orientation);
		expect(result.combined).toMatchObject({
			address: 'joint',
			owner,
			cells: ['a0', 'b0'],
			volumeM3: 6
		});
		expect(result.combined.provenance.history).toEqual([
			'original-wall',
			'a',
			'original-wall',
			'b',
			`merge:${orientation}`
		]);
		expect(result.rebound).toEqual({ a: 'joint', b: 'joint' });
		expect(readVolumePassport(result.register, 'a')).toBeUndefined();
		expect(readVolumePassport(register, 'a')).toEqual(a);
		expect(() => readVolumeMerge(register, [], ['a', 'b'], result.combined)).toThrow(/face/);
	}
);

test('a vertical merge across datum can retain an explicitly addressed below-grade anchor', () => {
	const a = occupied('a', ['above-cell']);
	const b = { ...occupied('b', ['below-cell']), datum: 'below' } as const;
	const register = createVolumePassportRegister([a, b]);
	const result = readVolumeMerge(
		register,
		[{ a: 'above-cell', b: 'below-cell', orientation: 'vertical' }],
		['a', 'b'],
		{ address: 'shared-base', siteAddress: 'yard', owner, datum: 'below' }
	);
	expect(result.combined.datum).toBe('below');
	expect(result.combined.cells).toEqual(['above-cell', 'below-cell']);
});

test.each(['below', 'above'] as const)(
	'renewal at %s datum keeps its buried predecessor readable',
	(datum) => {
		const register = createVolumePassportRegister([exampleRemains]);
		const result = readVolumeRenewal(register, 'wall', {
			address: 'court',
			siteAddress: 'yard',
			cells: ['court-cell'],
			datum,
			owner,
			use: 'civic',
			volumeM3: 8
		});
		expect(result.renewed.datum).toBe(datum);
		expect(result.renewed.foundation).toEqual(exampleRemains.foundation);
		expect(result.renewed.age.buildPhase).toBe(exampleRemains.age.buildPhase + 1);
		expect(result.renewed.provenance).toMatchObject({
			reclaimedFrom: 'wall',
			history: ['original-wall', 'wall', 'renew:court']
		});
		expect(readBuriedRemains(result.register, 'yard')).toEqual([exampleRemains]);
		expect(readVolumePassport(register, 'court')).toBeUndefined();
	}
);

test('the reserve accounts for material and nutrients, and rejects duplicate recovery', () => {
	const opening = createMaterialLedger();
	const ledger = readMaterialDeposit(opening, exampleRemains, { materialM3: 4, nutrientKg: 3 });
	const material = exampleRemains.provenance.material;
	expect(readMaterialReserve(opening)).toEqual({ materialM3: 0, nutrientKg: 0 });
	expect(
		readMaterialWithdrawal(ledger, { material, materialM3: 2, nutrientKg: 4 })
	).toBeUndefined();
	const withdrawal = readMaterialWithdrawal(ledger, { material, materialM3: 2, nutrientKg: 1 });
	if (!withdrawal) throw new Error('Expected to withdraw reserve');
	expect(readMaterialReserve(withdrawal.ledger)).toEqual({ materialM3: 2, nutrientKg: 2 });
	expect(readMaterialReserve(ledger)).toEqual({ materialM3: 4, nutrientKg: 3 });
	expect(withdrawal.contributions[0].history).toContain('wall');
	expect(() =>
		readMaterialDeposit(withdrawal.ledger, exampleRemains, { materialM3: 1, nutrientKg: 1 })
	).toThrow(/already/);
});
