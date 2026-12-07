import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import { createEditedHouse, createHouseDocument } from './index';
import { createDressStream, createPartStream, createTypologyStream } from './streams';

test('house streams derive by template and variation or by user part identity', () => {
	const house = createHouseDocument({ seed: 7, settings: { typology: 'tower', style: 'organic' } });
	const rerolledHouse = createEditedHouse(house, { action: 'reroll' });
	const expectedStream = Random.create({ seed: 7 });
	expect(createTypologyStream(house).seed).toBe(expectedStream.derive('typology/tower/0').seed);
	expect(createTypologyStream(rerolledHouse).seed).toBe(
		expectedStream.derive('typology/tower/1').seed
	);
	expect(createDressStream(house).seed).toBe(expectedStream.derive('dress/organic/0').seed);
	expect(createDressStream(rerolledHouse).seed).toBe(expectedStream.derive('dress/organic/1').seed);
	expect(createPartStream(house, 'loggia-1').seed).toBe(
		expectedStream.derive('part/loggia-1').seed
	);
	expect(createPartStream(rerolledHouse, 'loggia-1').seed).toBe(
		createPartStream(house, 'loggia-1').seed
	);
});
