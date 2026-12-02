import { expect, test } from 'bun:test';
import { defineInput } from '$lib/core/params';
import { runCode } from './code-client';

const schema = defineInput({
	height: { label: 'Height', unit: 'm', min: 1, max: 10, step: 1, default: 4 }
});
const input = { height: 4 };

test('terminates a runaway module after readiness and runs the next edit in a fresh worker', async () => {
	const signal = new AbortController().signal;
	const runaway = await runCode(
		{ schema, input, source: 'while (true) {}\nexport default {};' },
		signal
	);
	expect(runaway).toEqual({ ok: false, diagnostic: { message: 'Code execution timed out' } });
	const next = await runCode(
		{
			schema,
			input,
			source: 'const height: number = 7; export default { kind: "request", input: { height } };'
		},
		signal
	);
	expect(next).toEqual({ ok: true, output: { kind: 'request', input: { height: 7 } } });
}, 15_000);

test('passes an authored PlaceableObject frame through the worker transfer', async () => {
	const source = `
		import { PlaceableObject } from '$lib/core/object';
		import { resolveSurfaces } from '$lib/scene/surface';
		const shape = { kind: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
		export default (input: { height: number }) => {
			const object = PlaceableObject.create({
				id: 'triangle', slots: ['tile'], parts: [{ id: 'one', slot: 'tile', shape }],
				footprint: { width: 1, depth: 1 }, anchors: []
			});
			return {
				kind: 'frame', input, view: 'plan',
				drawables: resolveSurfaces(object, { tile: { color: '--paper', finish: 'matte' } }),
				readings: [{ id: 'faces', label: 'Faces', value: 1 }]
			};
		};
	`;
	const result = await runCode({ schema, input, source }, new AbortController().signal);
	expect(result).toEqual({
		ok: true,
		output: {
			kind: 'frame',
			input,
			view: 'plan',
			drawables: [
				{
					id: 'one',
					color: '--paper',
					finish: 'matte',
					shape: { kind: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }
				}
			],
			readings: [{ id: 'faces', label: 'Faces', value: 1 }]
		}
	});
});
