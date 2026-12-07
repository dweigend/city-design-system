import { expect, mock, test } from 'bun:test';
import { defineInput, resolveInput, type InputSchema } from '$lib/core/params';
import type { DemoRun } from '../_inspector/demo-wire';
import { readInspectorGroups } from '../_inspector/gui-adapter';
import { createSession } from '../_inspector/session';
import { createCityControls } from './demo';
import { inputs as cityPlan } from './presets/1-plan';
import { inputs as cityLattice } from './presets/4-lattice';

function citySession(editedInputs: InputSchema = cityLattice) {
	const presets = [
		{ id: 'city/lattice', label: 'Lattice', source: '// lattice', inputs: cityLattice },
		{ id: 'city/plan', label: 'Plan', source: '// plan', inputs: cityPlan }
	].map((preset) => ({ ...preset, input: resolveInput(preset.inputs) }));
	const edited = Promise.withResolvers<void>();
	const jobs: DemoRun[] = [];
	const session = createSession({
		schema: cityLattice,
		presets,
		initialFrame: { kind: 'frame', input: presets[0].input, drawables: [], readings: [] },
		initialView: 'iso',
		async run(job) {
			jobs.push(job);
			const presetInputs = job.preset === 'city/plan' ? cityPlan : cityLattice;
			const inputs = job.source ? editedInputs : presetInputs;
			if (job.source) edited.resolve();
			return {
				ok: true,
				inputs,
				frame: {
					kind: 'frame',
					input: resolveInput(inputs, job.values),
					drawables: [],
					readings: [],
					timing: { setupMs: 0, drawMs: 0, encodeMs: 0, triangles: 0 }
				}
			};
		}
	});
	const onParameterEdit = mock();
	const controls = createCityControls(session, {}, onParameterEdit);
	const fields = () => readInspectorGroups(controls.gui).flatMap(({ controls }) => controls);
	function readSlider(label: string) {
		const field = fields().find((control) => control.label === label);
		if (field?.kind !== 'number' || !field.onCommit) throw new Error(`Missing slider ${label}`);
		return { ...field, onCommit: field.onCommit };
	}
	return { session, controls, fields, readSlider, jobs, edited, onParameterEdit };
}

test('city taper changes presentation on shipped source and draws with accepted edited source', async () => {
	const { session, controls, readSlider, jobs, edited, onParameterEdit } = citySession();
	session.start();
	await Promise.resolve();
	const shippedFrame = session.snapshot.frame;
	readSlider('Taper').onChange(0.5);
	expect(onParameterEdit).toHaveBeenCalledTimes(1);
	expect(session.snapshot.input.taper).toBe(0.5);
	expect(session.snapshot.frame).toBe(shippedFrame);
	expect(jobs).toHaveLength(1);

	const source = '// edited lattice';
	session.setCodeOpen(true);
	session.editSource(source);
	await edited.promise;
	await Promise.resolve();
	readSlider('Taper').onChange(-0.5);
	await Promise.resolve();
	expect(onParameterEdit).toHaveBeenCalledTimes(2);
	expect(jobs).toHaveLength(3);
	expect(jobs[2]).toMatchObject({ source, values: { taper: -0.5 } });
	expect(session.snapshot.frame.input.taper).toBe(-0.5);
	controls.close();
	session.close();
});

test('a live-edited City preset can switch Complexity from a slider to a switch', async () => {
	const editedInputs = defineInput({
		...cityLattice,
		complexity: { kind: 'boolean', label: 'Complexity', default: false }
	});
	const { session, controls, fields, readSlider, edited } = citySession(editedInputs);
	const previous = readSlider('Complexity');
	session.setCodeOpen(true);
	session.editSource('// edited complexity');
	await edited.promise;
	await Promise.resolve();

	const complexity = fields().find(({ label }) => label === 'Complexity');
	if (complexity?.kind !== 'boolean') throw new Error('Expected a Complexity switch');
	expect(complexity.value).toBe(false);
	previous.onCommit(0.5);
	expect(session.snapshot.input.complexity).toBe(false);
	complexity.onChange(true);
	expect(session.snapshot.input.complexity).toBe(true);
	controls.close();
	session.close();
});

test('city plan hides storeys and complexity without losing their values across steps', async () => {
	const { session, controls, fields, readSlider, jobs, onParameterEdit } = citySession();
	const storeys = readSlider('Peak storeys');
	storeys.onCommit(42);
	readSlider('Complexity').onCommit(0.25);
	await Promise.resolve();
	controls.selectStep('01');
	await Promise.resolve();
	expect(fields().map(({ label }) => label)).not.toContain('Peak storeys');
	expect(fields().map(({ label }) => label)).not.toContain('Complexity');
	const jobCount = jobs.length;
	storeys.onCommit(11);
	expect(jobs).toHaveLength(jobCount);
	expect(onParameterEdit).toHaveBeenCalledTimes(2);
	controls.selectStep('04');
	await Promise.resolve();
	expect(readSlider('Peak storeys').value).toBe(42);
	expect(readSlider('Complexity').value).toBe(0.25);
	controls.close();
	expect(fields()).toEqual([]);
	session.close();
});
