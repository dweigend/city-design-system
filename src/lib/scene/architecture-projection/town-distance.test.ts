import { expect, test } from 'bun:test';
import { createTownStage, planTownSheet } from './index';

const baseSetup = {
	shape: 'rectangle',
	style: 'memphis',
	height: 3,
	width: 20,
	complexity: 0.6,
	seed: 1,
	level: 'full'
} as const;

let cachedTown: ReturnType<typeof createTownStage> | undefined;
function sharedTown() {
	cachedTown ??= createTownStage(1);
	return cachedTown;
}

test('town projection demotes salient near houses by view span while keeping plain houses plain', () => {
	const plan = planTownSheet(sharedTown(), 'all', baseSetup, 'one');
	const close = plan.readDetails(undefined, undefined, 20);
	const middle = plan.readDetails(undefined, undefined, 60);
	const distant = plan.readDetails(undefined, undefined, 140);

	const nearHouse = close.find(({ level }) => level === 'near');
	const farHouse = distant.find(({ id }) => id === nearHouse?.id);
	if (!nearHouse || !farHouse) throw new Error('Expected a salient near house across spans');

	expect(middle.find(({ id }) => id === nearHouse.id)?.level).toBe('mid');
	expect(farHouse.level).toBe('far');
	expect(farHouse.build().drawables.length).toBeLessThanOrEqual(nearHouse.build().drawables.length);

	const salientIds = new Set(close.map(({ id }) => id));
	const plainHouse = plan.houses.find(({ id }) => !salientIds.has(id));
	if (!plainHouse) throw new Error('Expected a plain house in the town sheet');
	for (const span of [12, 20, 60, 140])
		expect(
			plan.readDetails(undefined, undefined, span).some(({ id }) => id === plainHouse.id)
		).toBe(false);
});

test.each(['silhouette', 'transparent', 'hidden'] as const)(
	'town projection honors %s focus before emitting detail jobs',
	(level) => {
		const plan = planTownSheet(sharedTown(), 'block', { ...baseSetup, level }, 'one');
		expect(plan.readDetails()).toEqual([]);
		expect(plan.readDetails(undefined, undefined, 20)).toEqual([]);
	}
);

test('pencil focus still respects salience cap and presentedShells exclusions with and without viewSpanM', () => {
	const plan = planTownSheet(sharedTown(), 'block', { ...baseSetup, level: 'pencil' }, 'one');
	expect(plan.readDetails(0)).toEqual([]);
	expect(plan.readDetails(0, undefined, 20)).toEqual([]);

	const jobs = plan.readDetails();
	const first = jobs[0];
	if (!first) throw new Error('Expected at least one salient pencil job');
	expect(first.level).toBe('pencil');
	const presented = new Map([[first.id, true]]);
	expect(plan.readDetails(undefined, presented).some(({ id }) => id === first.id)).toBe(false);
	expect(plan.readDetails(undefined, presented, 20).some(({ id }) => id === first.id)).toBe(false);
});
