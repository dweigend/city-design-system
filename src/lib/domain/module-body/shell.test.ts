import { expect, test } from 'bun:test';
import type { Vec2, Vec3 } from '../../core/geometry';
import {
	buildPiercedShell,
	buildShell,
	readFacetOutline,
	readShellExit,
	readShellOutline,
	worldBodyFrame
} from './index';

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

/** A box guest from x0 to x1 across the +X plate, at mid width and mid height of the core. */
const guestBox = (
	x0: number,
	x1: number,
	y: readonly [number, number] = [0.5, 1.5],
	z: readonly [number, number] = [2, 3.5]
) => ({
	cornersM: [x0, x1].flatMap((x) => y.flatMap((yy) => z.map((zz): Vec3 => [x, yy, zz]))),
	axis: [1, 0, 0] as Vec3
});

test('a guest that exits a plate cuts a hole framed by a four-bar collar', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	const shell = buildShell({ ...params, offsetM: 1.5 }, [core], frame, 0);
	const guest = guestBox(3.4, 7.5);
	const exit = readShellExit(shell, frame, guest.cornersM, guest.axis);
	if (!exit) throw new Error('The +X plate is missing');
	const { shell: cut, opening } = buildPiercedShell(shell, frame, exit.face, guest, {
		cut: 'pierce',
		clearanceM: 0.03
	});
	expect(cut.openings).toHaveLength(1);
	const collar = cut.pieces.find(({ kind }) => kind === 'collar');
	expect(collar?.partsM).toHaveLength(4);
	const plate = cut.pieces.find(({ id }) => `${id}/outer` === exit.face);
	expect(plate?.facesM.some(({ holesM }) => holesM?.length)).toBe(true);
	expect(opening.protrusionM).toBeGreaterThan(1.5);
	expect(opening.rimM).toHaveLength(4);
});

test('rejects a guest that stops inside the shell or crowds the plate edge', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	const shell = buildShell({ ...params, offsetM: 1.5 }, [core], frame, 0);
	const options = { cut: 'pierce', clearanceM: 0.03 };
	const face = readShellExit(shell, frame, guestBox(3.4, 7.5).cornersM, [1, 0, 0])?.face ?? '';
	expect(() => buildPiercedShell(shell, frame, face, guestBox(3.4, 5.2), options)).toThrow(
		'fails to exit'
	);
	expect(() =>
		buildPiercedShell(shell, frame, face, guestBox(3.4, 7.5, [-1.4, 0]), options)
	).toThrow('misses the margins');
});

test('two openings one above the other leave plate material only around both', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	const shell = buildShell({ ...params, offsetM: 1.5 }, [core], frame, 0);
	const options = { clearanceM: 0.03 };
	const low = guestBox(3.4, 7.5);
	const face = readShellExit(shell, frame, low.cornersM, low.axis)?.face ?? '';
	const first = buildPiercedShell(shell, frame, face, low, { ...options, cut: 'low' });
	const high = guestBox(3.4, 7.5, [0.5, 1.5], [4.6, 5.8]);
	const second = buildPiercedShell(first.shell, frame, face, high, { ...options, cut: 'high' });
	const plate = second.shell.pieces.find(({ id }) => `${id}/outer` === face);
	const centres = [first.opening, second.opening].map(({ rimM }) =>
		[0, 1, 2].map((i) => rimM.reduce((total, point) => total + point[i], 0) / rimM.length)
	);
	for (const part of plate?.partsM ?? []) {
		const points = part.flat();
		const holds = (centre: number[]) =>
			[0, 1, 2].every(
				(i) =>
					Math.min(...points.map((point) => point[i])) < centre[i] &&
					Math.max(...points.map((point) => point[i])) > centre[i]
			);
		expect(centres.some(holds)).toBe(false);
	}
	expect(plate?.partsM).toHaveLength(5);
});

test('rejects a nonfinite rim and plates collapsed by rounding in world coordinates', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	expect(() => buildShell({ ...params, rimM: Infinity }, [core], frame, 0)).toThrow(RangeError);
	expect(() => buildShell({ ...params, thicknessM: Number.MIN_VALUE }, [core], frame, 0)).toThrow(
		RangeError
	);
});

test('a guest axis must have a nonzero horizontal component', () => {
	const core = [...lift(box, 0), ...lift(box, 6)];
	const shell = buildShell({ ...params, offsetM: 1.5 }, [core], frame, 0);
	const guest = guestBox(3.4, 7.5);
	const exit = readShellExit(shell, frame, guest.cornersM, guest.axis);
	if (!exit) throw new Error('Expected an exit');
	expect(() =>
		buildPiercedShell(
			shell,
			frame,
			exit.face,
			{ ...guest, axis: [0, 0, 1] },
			{ cut: 'vertical', clearanceM: 0.03 }
		)
	).toThrow('Pierce guest needs a nonzero horizontal axis');
});
