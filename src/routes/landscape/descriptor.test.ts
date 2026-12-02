import { expect, test } from 'bun:test';
import { readLandscapeQuery, terrainParameters, terrainSchema, viewParameter } from './descriptor';

test('the landscape reference uses the model input schema and a presentation-only view', () => {
	expect(Object.keys(terrainSchema)).toEqual(terrainParameters.map(({ id }) => id));
	for (const { id, kind, description, ...metadata } of terrainParameters) {
		expect(kind).toBe('number');
		expect(metadata).toEqual(terrainSchema[id]);
		expect(description.length).toBeGreaterThan(0);
	}
	expect(viewParameter.scope).toBe('view');
	expect(terrainSchema).not.toHaveProperty(viewParameter.id);
	expect(readLandscapeQuery(new URLSearchParams())).toEqual({
		preset: 'overview',
		view: 'iso',
		input: { seed: 1201, sinuosity: 1.15, relief: 0, runoff: 1 }
	});
});

test('landscape accepts all deep-link inputs and selects the side-lake preset', () => {
	expect(readLandscapeQuery(new URLSearchParams('seed=42&relief=1&view=plan'))).toEqual({
		preset: 'side-lake',
		view: 'plan',
		input: { seed: 42, sinuosity: 1.15, relief: 1, runoff: 1 }
	});
	expect(
		readLandscapeQuery(new URLSearchParams('seed=99&sinuosity=1.28&relief=.4&runoff=1.5')).input
	).toEqual({ seed: 99, sinuosity: 1.28, relief: 0.4, runoff: 1.5 });
});

test('landscape ignores invalid query values and keeps numeric overrides in bounds', () => {
	expect(
		readLandscapeQuery(new URLSearchParams('seed=-1&sinuosity=Infinity&relief=-1&runoff=2&view=no'))
	).toEqual({
		preset: 'overview',
		view: 'iso',
		input: { seed: 1201, sinuosity: 1.15, relief: 0, runoff: 1.5 }
	});
});
