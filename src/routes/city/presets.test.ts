import { expect, test } from 'bun:test';
import { createDemoRunner } from '../_inspector/demo-runner';
import { presetRequest, testPresetFiles } from '../_inspector/preset-contract.test';
import * as plan from './presets/1-plan';
import * as districts from './presets/2-districts';
import * as buildings from './presets/3-buildings';
import * as lattice from './presets/4-lattice';

testPresetFiles(new URL('./presets/', import.meta.url), {
	'1-plan': plan,
	'2-districts': districts,
	'3-buildings': buildings,
	'4-lattice': lattice
});

test('city presets share the parcel and storey limits and commit geometry on release', () => {
	for (const { inputs } of [plan, districts, buildings, lattice]) {
		expect(inputs.parcels).toMatchObject({ min: 10, max: 30, default: 24, commit: 'release' });
		expect(inputs.storeys).toMatchObject({ min: 1, max: 120, default: 120, commit: 'release' });
		for (const key of ['complexity', 'relief', 'sinuosity', 'runoff'] as const) {
			expect(inputs[key].commit).toBe('release');
		}
	}
});

test('a replaced Buildings detail pass stops at the next checkpoint', async () => {
	const controller = new AbortController();
	const steps: string[] = [];
	const scene = { stage: { label: 'Buildings' }, drawables: [] };
	const run = createDemoRunner(
		async () => ({
			label: 'Buildings',
			inputs: {},
			*default() {
				try {
					yield scene;
					steps.push('snapshot');
					yield;
					steps.push('remaining details');
					return scene;
				} finally {
					steps.push('closed');
				}
			}
		}),
		async () => undefined
	);
	const { reply } = await run(
		presetRequest(),
		undefined,
		() => steps.push('preview'),
		async () => {
			if (steps.includes('snapshot')) controller.abort();
			controller.signal.throwIfAborted();
		}
	);
	expect(reply.ok).toBe(false);
	expect(steps).toEqual(['preview', 'snapshot', 'closed']);
});
