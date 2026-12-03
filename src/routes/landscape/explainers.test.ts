import { expect, test } from 'bun:test';
import { createLandscapeScenes } from './explainer-scenes';

test('the course-derived section contains the river and four exposed sediment bands', () => {
	const { layers } = createLandscapeScenes().strip();
	const river = layers.strip.find(({ id }) => id === 'river');
	expect(river?.shape.kind === 'mesh' && river.shape.indices.length).toBeGreaterThan(0);
	expect(layers.strip.map(({ id }) => id)).toEqual(
		expect.arrayContaining(['earth', 'limestone', 'sandstone', 'humus'])
	);
});
