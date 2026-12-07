import { expect, test } from 'bun:test';
import { createBandShell, createTensileSail } from '../module-body';
import { example } from './example';
import { createFacadeBands, createTensionPatch } from './index';

test('forwards both surveyed shell builders through the HE6 compatibility entry', () => {
	expect(createFacadeBands).toBe(createBandShell);
	expect(createTensionPatch).toBe(createTensileSail);

	const { bands, patch } = example();
	expect(bands.slots).toEqual(['envelope-band', 'envelope-clip']);
	expect(patch.slots).toEqual(['membrane', 'envelope-clip']);
});
