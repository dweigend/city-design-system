import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { projectDockingStudy } from '$lib/scene/architecture-projection';
import { presetRequest, presetRunner, testPresetFiles } from '../_inspector/preset-contract.test';
import * as court from './presets/1-court';
import * as setback from './presets/2-setback';
import * as frame from './presets/3-frame';
import * as envelope from './presets/4-envelope';
import * as comparison from './presets/5-comparison';
import * as docking from './presets/6-docking';
import * as tubes from './presets/7-tubes';

testPresetFiles(new URL('./presets/', import.meta.url), {
	'1-court': court,
	'2-setback': setback,
	'3-frame': frame,
	'4-envelope': envelope,
	'5-comparison': comparison,
	'6-docking': docking,
	'7-tubes': tubes
});

test('the town sheet passes the worker codec with full stock context', async () => {
	const run = presetRunner(court);
	const { reply } = await run(
		presetRequest({
			values: { sheet: 'town' },
			inputKinds: { sheet: 'choice' }
		})
	);
	if (!reply.ok) throw new Error(reply.diagnostic.message);
	expect(reply.stage.landscape).toBe(true);
	if (reply.frame.kind !== 'frame') throw new Error('Expected town frame');
	expect(reply.frame.readings.find(({ id }) => id === 'houses')?.value).toBeGreaterThan(0);
});

test('editing the setback operator to baseline restores occupied storey cells', async () => {
	const text = await Bun.file(new URL('./presets/2-setback.ts', import.meta.url)).text();
	const run = presetRunner(setback);
	const { reply: shipped } = await run(presetRequest());
	const { reply: edited } = await run(
		presetRequest({
			source: text.replace("default: 'setback'", "default: 'baseline'")
		})
	);
	if (!shipped.ok) throw new Error(shipped.diagnostic.message);
	if (!edited.ok) throw new Error(edited.diagnostic.message);
	const occupied = (output: typeof shipped.frame) =>
		output.kind === 'frame'
			? Number(output.readings.find(({ id }) => id === 'occupied-cells')?.value)
			: 0;
	expect(occupied(edited.frame)).toBeGreaterThan(occupied(shipped.frame));
});

test('the preset controls camera values even with a capture URL', async () => {
	const source = await Bun.file(new URL('./presets/2-setback.ts', import.meta.url)).text();
	const run = presetRunner(setback);
	const request = presetRequest({ capture: { camera: { bearing: 0.75, elevation: 0.5 } } });
	const { reply: shipped } = await run(request);
	const { reply: linked } = await run({ ...request, source });
	const editedSource = source.replace('...camera', '...camera, bearing: 1.25');
	const { reply: edited } = await run({ ...request, source: editedSource });
	if (!shipped.ok) throw new Error(shipped.diagnostic.message);
	if (!linked.ok) throw new Error(linked.diagnostic.message);
	if (!edited.ok) throw new Error(edited.diagnostic.message);
	expect(shipped.stage.fit).toEqual({ bearing: 0.75, elevation: 0.5 });
	expect(linked.stage).toEqual(shipped.stage);
	expect(linked.frame).toEqual(shipped.frame);
	expect(edited.stage.fit).toEqual({ bearing: 1.25, elevation: 0.5 });
	expect(shipped.frame.input.variant).toBe('setback');
});

test.each([
	[{ camera: { bearing: Infinity } }, 'Capture.camera.bearing'],
	[{ camera: { width: 10 } }, 'Capture.camera.width: unknown key'],
	[{ zoom: 0 }, 'Capture.zoom: expected a positive zoom'],
	[{ relief: -1 }, 'Capture.relief'],
	[{ show: ['stripe', 'missing'] }, 'Capture.show[1]'],
	[{ levels: ['near', false] }, 'Capture.levels[1]'],
	[{ hidden: true }, 'Capture.hidden: unknown key']
] as const)('rejects malformed capture %j before drawing', async (capture, diagnostic) => {
	const run = presetRunner(setback);
	const { reply } = await run(presetRequest({ capture }));
	expect(reply).toMatchObject({
		ok: false,
		diagnostic: { message: expect.stringContaining(diagnostic) }
	});
});

test('docking studies retain collision, joint and service measurements', () => {
	for (const lattice of ['box', 'antiprism', 'diagrid', 'tree'] as const) {
		const { docked, rejected, joints } = projectDockingStudy(lattice);
		expect(docked).toBeGreaterThan(0);
		expect(rejected).toBeGreaterThan(0);
		expect(joints).toBe(docked);
	}
	for (const [tubeFill, value] of [
		['normal', 'Concealed'],
		['transparency', 'Visible']
	] as const) {
		const { readings } = tubes.default(resolveInput(tubes.inputs, { tubeFill }));
		expect(readings).toContainEqual({
			id: 'walkway-span',
			label: 'Walkway span',
			value: 24,
			unit: 'm'
		});
		expect(readings.find(({ id }) => id === 'water-service')?.value).toBe(value);
	}
});
