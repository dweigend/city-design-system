import { expect, test } from 'bun:test';
import { resolveInput, type InputSchema } from '$lib/core/params';
import { readParameters } from '../_inspector/groups';
import { readLandscapeQuery, viewParameter } from './demo';
import { inputs as terrainSchema } from './presets/1-overview';
import { inputs as meander } from './presets/2-meander';
import { inputs as sideLake } from './presets/4-side-lake';

const presets = [
	{ id: 'overview', inputs: terrainSchema },
	{ id: 'meander', inputs: meander },
	{ id: 'side-lake', inputs: sideLake }
];
const terrainParameters = readParameters(terrainSchema);
function readQuery(query: URLSearchParams) {
	const parsed = readLandscapeQuery(query, presets);
	const schema = presets.find(({ id }) => id === parsed.preset)?.inputs ?? terrainSchema;
	return { ...parsed, input: resolveInput(schema, parsed.values) };
}

test('the landscape reference uses the model input schema and a presentation-only view', () => {
	expect(Object.keys(terrainSchema)).toEqual(terrainParameters.map(({ id }) => id));
	for (const { id, kind, ...metadata } of terrainParameters) {
		expect(kind).toBe('number');
		expect(metadata).toEqual((terrainSchema as InputSchema)[id]);
		expect(metadata.description?.length).toBeGreaterThan(0);
	}
	expect(viewParameter.scope).toBe('view');
	expect(terrainSchema).not.toHaveProperty(viewParameter.id);
	expect(readQuery(new URLSearchParams())).toMatchObject({
		preset: 'overview',
		view: undefined,
		input: { seed: 1201, sinuosity: 1.15, relief: 0, runoff: 1 }
	});
});

test('landscape accepts all deep-link inputs and selects the side-lake preset', () => {
	expect(readQuery(new URLSearchParams('seed=42&relief=1&view=plan'))).toMatchObject({
		preset: 'side-lake',
		view: 'plan',
		input: { seed: 42, sinuosity: 1.15, relief: 1, runoff: 1 }
	});
	expect(
		readQuery(new URLSearchParams('seed=99&sinuosity=1.28&relief=.4&runoff=1.5')).input
	).toEqual({ seed: 99, sinuosity: 1.28, relief: 0.4, runoff: 1.5 });
});

test('landscape ignores invalid query values and keeps numeric overrides in bounds', () => {
	expect(
		readQuery(new URLSearchParams('seed=-1&sinuosity=Infinity&relief=-1&runoff=2&view=no'))
	).toMatchObject({
		preset: 'overview',
		view: undefined,
		input: { seed: 1201, sinuosity: 1.15, relief: 0, runoff: 1.5 }
	});
});

test('an explicit preset chooses its schema before resolving URL overrides', () => {
	expect(readQuery(new URLSearchParams('preset=side-lake&runoff=1.5'))).toMatchObject({
		preset: 'side-lake',
		values: { runoff: 1.5 },
		input: { seed: 42, sinuosity: 1.15, relief: 1, runoff: 1.5 }
	});
});
