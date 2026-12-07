import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { decodeOutput } from '../_inspector/codec';
import { retainFrameShapes } from '../_inspector/chapter-demo.svelte';
import { presetRequest, presetRunner, testPresetFiles } from '../_inspector/preset-contract.test';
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

test('capture URLs keep plate order and repainting retains transferred shape identities', async () => {
	const run = presetRunner(plates);
	const capture = { show: ['ground', 'stripe'], levels: ['near', 'pencil'], zoom: 1.2 };
	const request = presetRequest({
		capture,
		values: { compareLevels: true },
		inputKinds: { compareLevels: 'boolean', transparency: 'boolean' }
	});
	const { reply: plain } = await run(request);
	const { reply: transparent } = await run({
		...request,
		values: { ...request.values, transparency: true }
	});
	if (!plain.ok) throw new Error(plain.diagnostic.message);
	if (!transparent.ok) throw new Error(transparent.diagnostic.message);
	expect(plain.stage.label).toBe('Sample plates: Ground (Near), Ground (Pencil)');
	expect(plain.stage.fit?.zoom).toBe(1.2);
	expect(transparent.stage.display).toBe('transparency');
	const first = decodeOutput(plain.frame);
	const second = decodeOutput(transparent.frame);
	if (first.kind !== 'frame' || second.kind !== 'frame') throw new Error('Expected frames');
	const retain = retainFrameShapes();
	const solid = retain(first);
	const painted = retain(second);
	expect(second.drawables[0].shape).not.toBe(solid.drawables[0].shape);
	expect(painted.drawables.length).toBeGreaterThan(0);
	expect(painted.drawables).toHaveLength(solid.drawables.length);
	for (const [i, drawable] of painted.drawables.entries()) {
		expect(drawable.shape).toBe(solid.drawables[i].shape);
	}
});
