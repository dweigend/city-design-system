import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { testPresetFiles } from '../_inspector/preset-contract.test';
import * as library from './presets/1-library';
import * as plates from './presets/2-plates';
import * as stripes from './presets/3-stripes';

testPresetFiles(new URL('./presets/', import.meta.url), {
	'1-library': library,
	'2-plates': plates,
	'3-stripes': stripes
});

test('the library body projects without a stand assignment', () => {
	const frame = library.default(resolveInput(library.inputs));
	expect(frame.drawables.length).toBeGreaterThan(0);
	expect(frame.readings[0]).toMatchObject({ label: 'Body triangles' });
});

test('capture URLs keep plate order and display changes preserve geometry', () => {
	const capture = { show: ['ground', 'stripe'], levels: ['near', 'pencil'] } as const;
	const input = resolveInput(plates.inputs, { compareLevels: true });
	const plain = plates.default(input, capture);
	const transparent = plates.default({ ...input, transparency: true }, capture);
	expect(plain.stage.label).toBe('Sample plates: Ground (Near), Ground (Pencil)');
	expect(transparent.stage.display).toBe('transparency');
	expect(transparent.drawables.map(({ shape }) => shape)).toEqual(
		plain.drawables.map(({ shape }) => shape)
	);
});
