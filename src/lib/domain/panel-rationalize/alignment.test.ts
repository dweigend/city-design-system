import { expect, test } from 'bun:test';
import { readPanelArchetypes, type PanelArchetypeOptions, type PanelProfile } from './index';

const rectangle: PanelProfile['boundary'] = [
	[0, 0],
	[4, 0],
	[4, 3],
	[0, 3]
];
const taper: PanelProfile['boundary'] = [
	[0, 0],
	[4, 0],
	[3, 2],
	[0, 3]
];
const window: PanelProfile['boundary'] = [
	[1, 1],
	[2, 1],
	[2, 2],
	[1, 2]
];

function inventory(panels: readonly PanelProfile[], options?: PanelArchetypeOptions) {
	const result = readPanelArchetypes(panels, options);
	if (!result.ok) throw new Error(result.code);
	return result;
}

function panel(id: string, boundary = rectangle): PanelProfile {
	return { id, boundary };
}

test('aligns a translated and rotated boundary at a cyclic shift', () => {
	const rotation = Math.PI / 3;
	const c = Math.cos(rotation);
	const s = Math.sin(rotation);
	const rotated = [taper[2], taper[3], taper[0], taper[1]].map(
		([x, y]) => [10 + x * c - y * s, -8 + x * s + y * c] as const
	);
	const { assignments } = inventory([panel('A', taper), panel('B', rotated)]);
	const match = assignments.get('B');
	expect(match).toMatchObject({
		archetypeId: 'A',
		cyclicShift: 2,
		reversed: false,
		mirrored: false
	});
	expect(match?.rotationRad).toBeCloseTo(rotation, 12);
	expect(match?.maxAngleDeviationRad).toBeCloseTo(0, 12);
});

test('allows an exact right-angle alignment with zero tolerances', () => {
	const a = panel('A', taper);
	const b = panel(
		'B',
		taper.map(([x, y]) => [12 - y, 4 + x])
	);
	const result = inventory([a, b], { lengthToleranceM: 0, angleToleranceRad: 0 });
	expect(result.archetypes[0].count).toBe(2);
	expect(result.archetypes[0].maxAngleDeviationRad).toBe(0);
});

test('treats traversal winding independently of chirality', () => {
	const a = panel('A', taper);
	const b = panel('B', [...taper].reverse());
	const c = panel(
		'C',
		taper.map(([x, y]) => [x, -y])
	);
	const direct = inventory([a, b, c], { maxArchetypes: 1 });
	expect(direct.assignments.get('B')).toMatchObject({
		cyclicShift: 3,
		reversed: true,
		mirrored: false
	});
	expect(direct.unassigned).toEqual([{ panelId: 'C', code: 'archetype-limit' }]);
	const reflected = inventory([a, b, c], { maxArchetypes: 1, allowMirror: true });
	expect(reflected.assignments.get('C')).toMatchObject({
		cyclicShift: 0,
		reversed: false,
		mirrored: true
	});
});

test('keeps roles and displaced or missing openings distinct', () => {
	const a = { ...panel('A'), openings: [window], role: 'shell' };
	const b = {
		...panel('B'),
		openings: [window.map(([x, y]) => [x + 0.02, y] as const)],
		role: 'shell'
	};
	const c = { ...panel('C'), role: 'shell' };
	const d = { ...a, id: 'D', role: 'infill' };
	const result = inventory([a, b, c, d], { maxArchetypes: 1 });
	expect(result.unassigned.map(({ panelId }) => panelId)).toEqual(['B', 'C', 'D']);
});

test('aligns reflected opening layouts with the same transform as the boundary', () => {
	const offCenter = window.map(([x, y]) => [x, y - 0.5] as const);
	const a = { ...panel('A'), openings: [offCenter] };
	const mirrorTurn = ([x, y]: readonly [number, number]) => [y + 5, x + 7] as const;
	const b = { ...panel('B', rectangle.map(mirrorTurn)), openings: [offCenter.map(mirrorTurn)] };
	const result = inventory([a, b], { allowMirror: true });
	expect(result.assignments.get('B')).toMatchObject({ cyclicShift: 0, mirrored: true });
	expect(result.assignments.get('B')?.rotationRad).toBeCloseTo(Math.PI / 2, 12);
});

test('matches openings one-to-one even when the first opening has two candidates', () => {
	function opening(x: number): PanelProfile['boundary'] {
		return [
			[x, 1],
			[x + 0.02, 1],
			[x + 0.02, 1.02],
			[x, 1.02]
		];
	}
	const a = { ...panel('A'), openings: [opening(1), opening(1.08)] };
	const b = { ...panel('B'), openings: [opening(1.035), opening(0.96)] };
	expect(inventory([a, b], { lengthToleranceM: 0.05 }).archetypes[0].count).toBe(2);
});

test('enforces angle tolerances on both sides of a small known shear', () => {
	const a = panel('A');
	const b = panel('B', [
		[0, 0],
		[4, 0],
		[4.03, 3],
		[0.03, 3]
	]);
	const angle = Math.atan2(0.03, 3);
	const limit = { maxArchetypes: 1, lengthToleranceM: 0.01 };
	const under = inventory([a, b], { ...limit, angleToleranceRad: angle - 1e-8 });
	expect(under.unassigned).toEqual([{ panelId: 'B', code: 'archetype-limit' }]);
	const over = inventory([a, b], { ...limit, angleToleranceRad: angle + 1e-8 });
	expect(over.archetypes[0].maxAngleDeviationRad).toBeCloseTo(angle, 12);
});

test('distinguishes interior-angle differences greater than a half-turn', () => {
	const a = panel('A', [
		[0, 0],
		[4, 0],
		[2.05, 2],
		[2, 0.1],
		[1.95, 2]
	]);
	const b = panel('B', [
		[0, 0],
		[4, 0],
		[2.05, 2],
		[2, 4],
		[1.95, 2]
	]);
	const options = { maxArchetypes: 1, lengthToleranceM: 0.11 };
	expect(inventory([a, b], { ...options, angleToleranceRad: Math.PI }).unassigned).toHaveLength(1);
	const over = inventory([a, b], { ...options, angleToleranceRad: 2 * Math.PI });
	expect(over.archetypes[0].maxAngleDeviationRad).toBeGreaterThan(Math.PI);
});

test('keeps opening assignment and rotation invariant across all 16 cyclic starts', () => {
	const hole = (dx: number): PanelProfile['boundary'] => [
		[1.5 + dx, 1],
		[2.5 + dx, 1],
		[2.5 + dx, 2],
		[1.5 + dx, 2]
	];
	const wideBoundary: PanelProfile['boundary'] = [
		[0, 0],
		[4.008, 0],
		[4.008, 3],
		[0, 3]
	];
	for (let shiftA = 0; shiftA < rectangle.length; shiftA++) {
		const repBoundary = rectangle.map((_, i) => rectangle[(i + shiftA) % rectangle.length]);
		const rep: PanelProfile = { id: 'A', boundary: repBoundary, openings: [hole(0)] };
		for (let shiftB = 0; shiftB < wideBoundary.length; shiftB++) {
			const memBoundary = wideBoundary.map(
				(_, i) => wideBoundary[(i + shiftB) % wideBoundary.length]
			);
			const wide: PanelProfile = { id: 'B', boundary: memBoundary, openings: [hole(-0.005)] };
			const result = inventory([rep, wide], { maxArchetypes: 1, lengthToleranceM: 0.01 });
			expect(result.unassigned).toEqual([]);
			expect(result.archetypes[0].memberPanelIds).toEqual(['A', 'B']);
			expect(result.assignments.get('B')?.rotationRad).toBe(0);
		}
	}
});
