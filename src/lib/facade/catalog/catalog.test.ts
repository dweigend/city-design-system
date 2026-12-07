import { expect, test } from 'bun:test';
import { createScene } from './index';

function courtyard(missingFirst: boolean) {
	const house = createScene({ seed: 7 }).addHouse({ typology: 'courtyard', style: 'memphis' });
	const missing = missingFirst ? house.add('shell', { type: 'band', on: 'annex-9' }) : undefined;
	const loggia = house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	return { house, missing, loggia };
}

test('a missing-target part and a typology roundtrip leave keyed builds unchanged', () => {
	const plain = courtyard(false);
	const shifted = courtyard(true);
	expect(shifted.missing?.read()).toMatchObject({ status: 'skipped', reason: 'missing-target' });
	expect(shifted.loggia.id).toBe(plain.loggia.id);
	expect(shifted.loggia.read()).toEqual(plain.loggia.read());
	expect(plain.loggia.read().status).toBe('applied');
	expect(shifted.house.readBuild().geometry.bodies).toEqual(
		plain.house.readBuild().geometry.bodies
	);

	const { house } = plain;
	const before = house.readBuild();
	house.set({ typology: 'tower' });
	expect(house.read().figures).not.toEqual(before.figures);
	house.set({ typology: 'courtyard' });
	const after = house.readBuild();
	expect(after.figures).toEqual(before.figures);
	expect(after.geometry).toEqual(before.geometry);
});
