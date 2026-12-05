import { expect, test } from 'bun:test';
import type { Vec2, Vec3 } from '../../core/geometry';
import { buildShell, readFacetOutline, readShellOutline, worldBodyFrame } from './index';

const box: Vec2[] = [
	[0, 0],
	[4, 0],
	[4, 2],
	[0, 2]
];
const params = {
	body: 'shell',
	core: ['core'],
	frame: 'shell-frame',
	offsetM: 1,
	thicknessM: 0.1,
	facets: 4,
	rimM: 1
} as const;
const lift = (points: readonly Vec2[], z: number): Vec3[] => points.map(([x, y]) => [x, y, z]);
const frame = { ...worldBodyFrame, frame: 'shell-frame' };

test('four facets offset a box plan by the clearance on every side', () => {
	expect(readFacetOutline(box, 1, 4).map(([x, y]) => [x, y].map((v) => +v.toFixed(9)))).toEqual([
		[5, 3],
		[-1, 3],
		[-1, -1],
		[5, -1]
	]);
});

test('eight facets chamfer the corners and a wing leaves a re-entrant notch', () => {
	expect(readShellOutline([box], 1, 8)).toHaveLength(8);
	const wing: Vec2[] = [
		[4.7, 0.7],
		[7, 0.7],
		[7, 1.3],
		[4.7, 1.3]
	];
	const notched = readShellOutline([box, wing], 1, 4);
	expect(notched).toHaveLength(8);
	const shallow = wing.map(([x, y]): Vec2 => [x, y < 1 ? 0.2 : 1.8]);
	expect(readShellOutline([box, shallow], 1, 4)).toHaveLength(6);
});

test('the shell stands on legs at the lift and rises above the core', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	const shell = buildShell(params, [core], frame, 0);
	expect(shell.rimZ).toBe(7);
	expect(shell.legsM.length).toBeGreaterThanOrEqual(3);
	expect(shell.pieces.filter(({ kind }) => kind === 'plate')).toHaveLength(4);
	const turned = buildShell(params, [core], { ...frame, yawRad: 0.3 }, 0);
	expect(turned.outlineLocal).not.toEqual(shell.outlineLocal);
});

test('rejects fewer than three facets and a missing core', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	expect(() => buildShell({ ...params, facets: 2 }, [core], frame, 0)).toThrow(RangeError);
	expect(() => buildShell(params, [], frame, 0)).toThrow(RangeError);
});

test('rejects plates that would cross in a notch narrower than the plate', () => {
	const wing = (y0: number, y1: number): Vec2[] => [
		[4, y0],
		[7, y0],
		[7, y1],
		[4, y1]
	];
	const cores = [box, wing(0, 0.5), wing(1.5, 2)].map((plan) => [
		...lift(plan, 0),
		...lift(plan, 6)
	]);
	const notched = { ...params, offsetM: 0.2 };
	expect(buildShell(notched, cores, frame, 0).pieces.length).toBeGreaterThan(0);
	expect(() => buildShell({ ...notched, thicknessM: 0.6 }, cores, frame, 0)).toThrow(
		'Shell plates cross in a narrow notch'
	);
});
