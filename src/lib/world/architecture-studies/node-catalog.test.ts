import { expect, test } from 'bun:test';
import { bodyFrameRanges, bodyPlacementRanges } from '../../domain/module-body';
import {
	architectureStudyRegistry,
	createArchitectureNode,
	createEditedNode,
	listArchitectureNodes,
	readNodeLabel,
	readShellStudy,
	readNodeParameters
} from './index';

const placement = {
	id: '["body-placement","body","m1"]',
	op: 'body-placement',
	params: {
		version: 'body-model/1',
		body: 'm1',
		frame: 'world',
		profile: 'box',
		fill: [0.8, 1, 1],
		setbackM: 0.1
	}
};

test('every registered operation has an editor description with a readable label', () => {
	const described = listArchitectureNodes();
	expect(described.map(({ op }) => op)).toEqual([...architectureStudyRegistry.ids]);
	const labels = described.map(({ label }) => label);
	expect(new Set(labels).size).toBe(labels.length);
	for (const label of labels) expect(label).not.toMatch(/[[\]{}"]/);
});

test('a new palette node starts with parameters inside its declared ranges', () => {
	for (const { op, requiresAddresses } of listArchitectureNodes()) {
		const node = createArchitectureNode(op, op);
		if (requiresAddresses) {
			expect(node).toBeUndefined();
			continue;
		}
		expect(node?.op).toBe(op);
		for (const parameter of readNodeParameters(node ?? { id: op, op })) {
			if (parameter.kind !== 'number') continue;
			expect(parameter.value).toBeGreaterThanOrEqual(parameter.min);
			expect(parameter.value).toBeLessThanOrEqual(parameter.max);
		}
	}
	expect(createArchitectureNode('not-registered', 'x')).toBeUndefined();
});

test('parameters derive from the node itself, with defaults for unset or invalid values', () => {
	expect(
		Object.fromEntries(readNodeParameters(placement).map(({ id, value }) => [id, value]))
	).toEqual({
		profile: 'box',
		seating: 'foundation',
		'fill.0': 0.8,
		'fill.1': 1,
		'fill.2': 1,
		setbackM: 0.1
	});
	const frame = {
		id: 'f',
		op: 'body-frame',
		params: { yawRad: Math.PI / 6, offsetM: [1, 'x', 2] }
	};
	const values = Object.fromEntries(readNodeParameters(frame).map(({ id, value }) => [id, value]));
	expect(values.yawRad).toBeCloseTo(30);
	expect(values['offsetM.0']).toBe(1);
	expect(values['offsetM.1']).toBe(bodyFrameRanges.offsetM.default);
	expect(values).not.toHaveProperty('offsetM.2');
	expect(readNodeParameters({ id: 'g', op: 'gravity' })).toEqual([]);
});

test('an edit writes one validated value at its path and leaves the node untouched otherwise', () => {
	const edited = createEditedNode(placement, 'fill.1', bodyPlacementRanges.fill.min);
	expect(edited.params).toMatchObject({ fill: [0.8, bodyPlacementRanges.fill.min, 1] });
	expect(placement.params.fill).toEqual([0.8, 1, 1]);
	expect(createEditedNode(placement, 'fill.1', bodyPlacementRanges.fill.max + 1)).toBe(placement);
	expect(createEditedNode(placement, 'profile', 'oval')).toBe(placement);
	expect(createEditedNode(placement, 'unknown', 1)).toBe(placement);
	const frame = createArchitectureNode('body-frame', 'f');
	const turned = frame && createEditedNode(frame, 'yawRad', 30);
	expect((turned?.params as { yawRad: number }).yawRad).toBeCloseTo(Math.PI / 6);
});

test('labels name the operation and its subject instead of the encoded node ID', () => {
	expect(readNodeLabel(placement)).toBe('Body m1');
	expect(
		readNodeLabel({
			id: '["body-frame","frame","[\\"module-study\\",\\"frame\\",\\"m1\\"]"]',
			op: 'body-frame',
			params: { frame: '["module-study","frame","m1"]' }
		})
	).toBe('Frame m1');
	expect(readNodeLabel({ id: 'grow-along-axis', op: 'grow-along-axis' })).toBe('Growth');
	expect(readNodeLabel({ id: 'grow-along-axis-2', op: 'grow-along-axis' })).toBe('Growth 2');
});

test('unlocked recipe controls display the actual seeded choices', () => {
	const study = readShellStudy(19);
	const node = study.doc.nodes.find(({ op }) => op === 'shell-ensemble');
	if (!node) throw new Error('Expected a shell recipe');
	const parameters = readNodeParameters(node, study);
	const offset = parameters.find(({ id }) => id === 'choices.offsetM');
	expect(offset?.value).toBe(study.choices.offsetM);
	expect(offset?.value).not.toBe(offset?.default);
});
