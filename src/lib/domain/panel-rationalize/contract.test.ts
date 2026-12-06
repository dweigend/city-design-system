import { expect, test } from 'bun:test';
import { readPanelArchetypes, type PanelArchetypeOptions, type PanelProfile } from './index';

const rectangle: PanelProfile['boundary'] = [
	[0, 0],
	[4, 0],
	[4, 3],
	[0, 3]
];
function inventory(panels: readonly PanelProfile[], options?: PanelArchetypeOptions) {
	const result = readPanelArchetypes(panels, options);
	if (!result.ok) throw new Error(result.code);
	return result;
}

function panel(id: string, boundary = rectangle): PanelProfile {
	return { id, boundary };
}

test('sorts the panel set by stable ID and reports detached profiles and BOM counts', () => {
	const a = Object.freeze(
		panel('A', Object.freeze(rectangle.map((point) => Object.freeze(point))))
	);
	const b = Object.freeze(
		panel('B', [
			[0, 0],
			[4.008, 0],
			[4.008, 3],
			[0, 3]
		])
	);
	const input = Object.freeze([b, a]);
	const result = inventory(input);
	expect(result).toEqual(inventory([a, b]));
	expect(result.archetypes[0]).toMatchObject({ id: 'A', memberPanelIds: ['A', 'B'], count: 2 });
	expect(result.archetypes[0].maxEdgeLengthDeviationM).toBeCloseTo(0.008, 12);
	expect(result.archetypes[0].representative.boundary).not.toBe(a.boundary);
	expect(result.archetypes[0].representative.boundary[0]).not.toBe(a.boundary[0]);
	expect([...result.assignments.keys()]).toEqual(['A', 'B']);
});

test('chooses the lowest representative ID when two archetypes are compatible', () => {
	const a = panel('A');
	const b = panel('B', [
		[0, 0],
		[4.25, 0],
		[4.25, 3],
		[0, 3]
	]);
	const c = panel('C', [
		[0, 0],
		[4.125, 0],
		[4.125, 3],
		[0, 3]
	]);
	const result = inventory([c, b, a], { lengthToleranceM: 0.125 });
	expect(result.archetypes.map(({ id }) => id)).toEqual(['A', 'B']);
	expect(result.assignments.get('C')?.archetypeId).toBe('A');
});

test('enforces length bounds against the representative, including the exact endpoint', () => {
	const narrow = panel('A');
	const middle = panel('B', [
		[0, 0],
		[4.125, 0],
		[4.125, 3],
		[0, 3]
	]);
	const wide = panel('C', [
		[0, 0],
		[4.25, 0],
		[4.25, 3],
		[0, 3]
	]);
	const result = inventory([wide, middle, narrow], { maxArchetypes: 1, lengthToleranceM: 0.125 });
	expect(result.archetypes[0].maxEdgeLengthDeviationM).toBe(0.125);
	expect(result.archetypes[0].memberPanelIds).toEqual(['A', 'B']);
	expect(result.unassigned).toEqual([{ panelId: 'C', code: 'archetype-limit' }]);
});

test('keeps straight runs in the boundary topology', () => {
	const straight = panel('A', [
		[0, 0],
		[2, 0],
		[4, 0],
		[4, 3],
		[0, 3]
	]);
	const result = inventory([straight, panel('B')], { maxArchetypes: 1 });
	expect(result.archetypes[0].representative.boundary).toHaveLength(5);
	expect(result.unassigned).toEqual([{ panelId: 'B', code: 'archetype-limit' }]);
});

test('returns explicit errors for duplicates, nonfinite points, collapsed and crossing rings, and invalid holes', () => {
	const result = inventory([
		panel(''),
		panel('A'),
		panel('A', [
			[0, 0],
			[4, 0],
			[0, 3]
		]),
		panel('B', [
			[0, 0],
			[Infinity, 0],
			[0, 1]
		]),
		panel('C', [
			[0, 0],
			[2, 0],
			[2, 0],
			[0, 1]
		]),
		panel('D', [
			[0, 0],
			[4, 0],
			[0, 3],
			[4, 4]
		]),
		{
			...panel('E'),
			openings: [
				[
					[0, 0],
					[1, 1],
					[0, 2]
				]
			]
		}
	]);
	expect(result.archetypes).toEqual([]);
	expect(result.unassigned).toEqual([
		{ panelId: '', code: 'invalid-id' },
		{ panelId: 'A', code: 'duplicate-id' },
		...['B', 'C', 'D', 'E'].map((panelId) => ({ panelId, code: 'invalid-profile' as const }))
	]);
});

test('honors a zero budget and rejects invalid options', () => {
	expect(inventory([panel('A')], { maxArchetypes: 0 }).unassigned).toEqual([
		{ panelId: 'A', code: 'archetype-limit' }
	]);
	for (const options of [
		{ maxArchetypes: 1.5 },
		{ lengthToleranceM: -1 },
		{ angleToleranceRad: NaN }
	]) {
		expect(readPanelArchetypes([], options)).toEqual({ ok: false, code: 'invalid-options' });
	}
});
