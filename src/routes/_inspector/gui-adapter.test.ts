import { expect, mock, spyOn, test } from 'bun:test';
import { createGui, createObjectTarget, type Gui } from '$lib/core/gui';
import { defineChoice, defineInput, resolveInput, type InputSchema } from '$lib/core/params';
import { createSessionTarget, readInspectorGroups } from './gui-adapter';
import { createSession } from './session';
import type { Frame, Input } from './types';

const targetOptions = { id: 'specimens', label: 'Material' };
const height = { label: 'Height', unit: 'm', min: 0.1, max: 1.1, step: 0.2, default: 0.1 };

function frame(input: Input): Frame {
	return { kind: 'frame', input, drawables: [], readings: [] };
}

function localSession(schema: InputSchema, input = resolveInput(schema)) {
	return createSession({
		schema,
		presets: [{ id: 'initial', label: 'Initial', source: '// initial', input }],
		initialFrame: frame(input),
		initialView: 'iso',
		produce: frame
	});
}

function slider(gui: Gui) {
	const control = readInspectorGroups(gui)[0].controls.find((control) => control.kind === 'number');
	if (!control || !control.onCommit) throw new Error('Expected a slider with a commit callback');
	return { ...control, onCommit: control.onCommit };
}

test('live drag writes once per step and unchanged release finishes without writing', () => {
	const session = localSession(defineInput({ height }));
	const setInput = spyOn(session, 'setInput');
	const target = createSessionTarget(session, targetOptions);
	const gui = createGui(target);
	const finish = mock();
	gui.controller(target, 'height')?.onFinishChange(finish);
	const control = slider(gui);
	control.onChange(0.3);
	control.onChange(0.5);
	expect(setInput).toHaveBeenCalledTimes(2);
	expect(finish).not.toHaveBeenCalled();
	slider(gui).onCommit(0.5);
	expect(setInput).toHaveBeenCalledTimes(2);
	expect(finish).toHaveBeenCalledTimes(1);
	expect(finish).toHaveBeenCalledWith(0.5);
	gui.delete();
	session.close();
});

test('a release slider writes a changed final value once and skips unchanged writes', () => {
	const session = localSession(defineInput({ height: { ...height, commit: 'release' } }));
	const write = mock((_patch: Partial<Input>, merged: Input) => session.setInput(merged));
	const gui = createGui(createSessionTarget(session, { ...targetOptions, write }));
	const control = slider(gui);
	expect(control.commit).toBe('release');
	control.onCommit(control.value);
	expect(write).not.toHaveBeenCalled();
	control.onCommit(0.5);
	expect(write).toHaveBeenCalledTimes(1);
	expect(write).toHaveBeenCalledWith({ height: 0.5 }, { height: 0.5 }, true);
	slider(gui).onCommit(0.5);
	expect(write).toHaveBeenCalledTimes(1);
	gui.delete();
	session.close();
});

const level = defineChoice({
	label: 'Level',
	default: 'near',
	options: [
		{ value: 'near', label: 'Near' },
		{ value: 'far', label: 'Far' }
	]
});
const compareLevels = { kind: 'boolean', label: 'Compare levels', default: true } as const;

test('reads a projected schema while writes use the full session input', () => {
	const schema = defineInput({ height, level });
	const session = localSession(schema, { height: 0.5, level: 'far' });
	const target = createSessionTarget(session, {
		...targetOptions,
		schema: () => ({ level: session.snapshot.inputs.level })
	});
	const gui = createGui();
	gui.addFolder('Material', { open: false });
	gui.add(target);
	const [group] = readInspectorGroups(gui);
	expect(group.defaultOpen).toBe(false);
	expect(group.controls.map(({ label }) => label)).toEqual(['Level']);
	const [control] = group.controls;
	if (control.kind !== 'choice') throw new Error('Expected a Level choice');
	control.onChange('near');
	expect(session.snapshot.input).toEqual({ height: 0.5, level: 'near' });
	gui.delete();
	session.close();
});

test('a route write rule sees the original patch, merged values and final flag', () => {
	const session = localSession(defineInput({ level, compareLevels }));
	const setInput = spyOn(session, 'setInput');
	const write = mock((patch: Partial<Input>, merged: Input) => {
		session.setInput(Object.hasOwn(patch, 'level') ? { ...merged, compareLevels: false } : merged);
	});
	const target = createSessionTarget(session, { ...targetOptions, write });
	const gui = createGui(target);
	const control = readInspectorGroups(gui)[0].controls[0];
	if (control.kind !== 'choice') throw new Error('Expected a level choice');
	control.onChange('far');
	expect(write).toHaveBeenCalledWith({ level: 'far' }, { level: 'far', compareLevels: true }, true);
	expect(setInput).toHaveBeenCalledTimes(1);
	expect(session.snapshot.input).toEqual({ level: 'far', compareLevels: false });
	target.set({ compareLevels: true });
	expect(write).toHaveBeenLastCalledWith(
		{ compareLevels: true },
		{ level: 'far', compareLevels: true },
		true
	);
	gui.delete();
	session.close();
});

test('preset schemas update controls, visibility, filtered options and action labels', async () => {
	const body = defineInput({ height, level });
	const plates = defineInput({
		compareLevels,
		level: { ...level, visibleWhen: { key: 'compareLevels', equals: false } }
	});
	const presets = [
		{ id: 'body', label: 'Body', source: '// body', inputs: body, input: resolveInput(body) },
		{
			id: 'plates',
			label: 'Plates',
			source: '// plates',
			inputs: plates,
			input: resolveInput(plates)
		}
	];
	const session = createSession({
		schema: body,
		presets,
		initialFrame: frame(presets[0].input),
		initialView: 'iso',
		async run({ preset, values }) {
			const inputs = preset === 'plates' ? plates : body;
			return {
				ok: true,
				inputs,
				frame: {
					...frame(resolveInput(inputs, values)),
					timing: { setupMs: 0, drawMs: 0, encodeMs: 0, triangles: 0 }
				}
			};
		}
	});
	const action = mock();
	const target = createSessionTarget(session, { ...targetOptions, actions: { apply: action } });
	const specimen = createObjectTarget(
		{
			specimen: defineChoice({
				label: 'Specimen',
				default: 'body',
				options: presets.map(({ id, label }) => ({ value: id, label }))
			})
		},
		undefined,
		{ label: target.label }
	);
	const gui = createGui(specimen).add(target);
	gui.controller(specimen, 'specimen')?.onChange(session.selectPreset);
	gui.controller(target, 'level')?.options(['near']);
	gui.addAction(target, 'apply').name(() => `Apply ${session.snapshot.preset.label}`);
	const group = () => readInspectorGroups(gui)[0];
	const oldSlider = slider(gui);
	const picker = group().controls[0];
	if (picker.kind !== 'choice') throw new Error('Expected a specimen choice');
	picker.onChange('plates');
	await Promise.resolve();
	expect(group().controls.map(({ label }) => label)).toEqual(['Specimen', 'Compare levels']);
	expect(group().actions?.[0].label).toBe('Apply Plates');
	group().actions?.[0].onClick();
	expect(action).toHaveBeenCalledTimes(1);
	const comparison = group().controls[1];
	if (comparison.kind !== 'boolean') throw new Error('Expected a compare levels switch');
	comparison.onChange(false);
	await Promise.resolve();
	expect(group().controls[2]).toMatchObject({ label: 'Level', options: [{ value: 'near' }] });
	picker.onChange('body');
	await Promise.resolve();
	expect(slider(gui).dispatchId).not.toBe(oldSlider.dispatchId);
	oldSlider.onCommit(0.5);
	expect(session.snapshot.input.height).toBe(0.1);
	gui.delete();
	session.close();
});

test('hydration preserves the canonical slider value and its formatted display separately', () => {
	const schema = defineInput({ height });
	const input = resolveInput(schema, { height: 0.3 });
	const session = localSession(schema, input);
	const gui = createGui(createSessionTarget(session, targetOptions));
	expect(input.height).not.toBe(0.3);
	expect(slider(gui)).toMatchObject({ value: input.height, displayValue: '0.3' });
	gui.delete();
	session.close();
});
