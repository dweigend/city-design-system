import { expect, test } from 'bun:test';
import { isConvexCounterclockwise, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	cellAreaM2,
	createStripSpace,
	fineCellWidth,
	minimumStripWidthM,
	parcelEdgeId,
	stripCounts,
	type Parcel
} from './index';

const parcel = (points: readonly Vec2[], court: number[] = []): Parcel => ({
	id: 'town/plot',
	corners: points.map((position, i) => ({ id: `c${i}`, position })),
	frontage: [parcelEdgeId('c0', 'c1')],
	courtEdges: court.map((i) => parcelEdgeId(`c${i}`, `c${(i + 1) % points.length}`)),
	baseZ: 0,
	storeyCount: 2
});

const notchedRing: Vec2[] = [
	[0, 0],
	[20, 0],
	[20, 12],
	[12, 12],
	[12, 6],
	[8, 8],
	[0, 12]
];

const shoelace = (ring: readonly Vec2[]) =>
	ring.reduce((sum, [x, y], i) => {
		const [u, v] = ring[(i + 1) % ring.length];
		return sum + (x * v - u * y) / 2;
	}, 0);

const area = (space: ReturnType<typeof createStripSpace>) =>
	space.cells.reduce((sum, cell) => sum + cellAreaM2(cell), 0);

test('a 9 × 12 m plot is a front and a rear cell; a 20 × 15 m plot three columns of two rows', () => {
	const small = createStripSpace(
		parcel([
			[0, 0],
			[9, 0],
			[9, 12],
			[0, 12]
		])
	);
	expect(small.cells.map(({ id }) => id)).toEqual([
		'town%2Fplot/strip/[0,0]',
		'town%2Fplot/strip/[0,1]'
	]);
	const wide = createStripSpace(
		parcel([
			[0, 0],
			[20, 0],
			[20, 15],
			[0, 15]
		])
	);
	expect(wide.cells).toHaveLength(6);
	expect(wide.cells.filter(({ sides }) => sides.some(({ frontage }) => frontage))).toHaveLength(3);
	expect(area(wide)).toBeCloseTo(300, 9);
});

test('a wedge keeps every cell at least the minimum width', () => {
	const wedge = createStripSpace(
		parcel([
			[0, 0],
			[24, 0],
			[14, 20],
			[10, 20]
		])
	);
	expect(area(wedge)).toBeCloseTo(280, 9);
	for (const cell of wedge.cells)
		expect(fineCellWidth(cell)).toBeGreaterThanOrEqual(minimumStripWidthM);
});

test('the rear edge onto a shared court is marked on the rear cells', () => {
	const space = createStripSpace(
		parcel(
			[
				[0, 0],
				[18, 0],
				[18, 12],
				[0, 12]
			],
			[2]
		)
	);
	const court = space.cells.filter(({ sides }) => sides.some(({ court }) => court));
	expect(court.map(({ id }) => id)).toEqual(
		space.cells.filter(({ id }) => id.endsWith(',1]')).map(({ id }) => id)
	);
});

test('a notched parcel is split into convex parts with seams, covering its area', () => {
	const notched = createStripSpace(
		parcel([
			[0, 0],
			[20, 0],
			[20, 12],
			[12, 12],
			[12, 6],
			[8, 8],
			[0, 12]
		])
	);
	expect(area(notched)).toBeCloseTo(shoelace(notchedRing), 9);
	expect(notched.cells.length).toBeGreaterThan(1);
});

test('a shallow rear notch splits into convex cells suitable for cladding', () => {
	const ring: Vec2[] = [
		[0, 0],
		[6, 0],
		[6, 16],
		[3, 15.96],
		[0, 16]
	];
	const space = createStripSpace(parcel(ring));
	expect(area(space)).toBeCloseTo(shoelace(ring), 9);
	for (const { quad } of space.cells) expect(isConvexCounterclockwise(quad)).toBe(true);
});

test('a 40 m frontage and 38 rear corners take bounded snapping choices', () => {
	const rear = Array.from({ length: 38 }, (_, i): Vec2 => {
		const x = 40 * (1 - i / 37);
		return [x, 16 + (x * (40 - x)) / 400];
	});
	const ring: Vec2[] = [[0, 0], [40, 0], ...rear];
	const space = createStripSpace(parcel(ring));
	expect(area(space)).toBeCloseTo(shoelace(ring), 9);
	for (const { quad } of space.cells) expect(isConvexCounterclockwise(quad)).toBe(true);
});

test('two adjacent frontage edges give the same strip addresses after rotating the ring', () => {
	const shape = {
		...parcel([
			[0, 0],
			[30, 0],
			[30, 10],
			[0, 10]
		]),
		frontage: [parcelEdgeId('c0', 'c1'), parcelEdgeId('c1', 'c2')]
	};
	const corners = [...shape.corners.slice(1), shape.corners[0]];
	expect(createStripSpace({ ...shape, corners })).toEqual(createStripSpace(shape));
});

test.each([0, -1, NaN, Infinity])('strip counts reject invalid dimensions (%s)', (invalid) => {
	expect(() => stripCounts(20, invalid)).toThrow(RangeError);
	expect(() => stripCounts(invalid, 20)).toThrow(RangeError);
});

test('strip counts preserve scale and aspect at extreme finite dimensions', () => {
	expect(stripCounts(1e308, 1e308)).toEqual({ columns: 6, rows: 7 });
	expect(stripCounts(1e308, 1e307)).toEqual({ columns: 22, rows: 2 });
	expect(stripCounts(1e308, 1e-308)).toEqual({ columns: 48, rows: 1 });
	expect(stripCounts(1e-308, 1e308)).toEqual({ columns: 1, rows: 48 });
});

const splitRing: Vec2[] = [
	[67.16, 49.16],
	[0, 0],
	[65.44, -20.33],
	[82.96, 13.28],
	[83.93, 14.05],
	[122.49, 23.65],
	[126.13, 91.85]
];

function checkStripSides(input: Parcel) {
	const space = createStripSpace(input);
	const boundary = new Set(
		input.corners.map(({ id }, i) =>
			parcelEdgeId(id, input.corners[(i + 1) % input.corners.length].id)
		)
	);
	const cells = new Map(space.cells.map((cell) => [cell.id, cell]));
	for (const cell of space.cells) {
		expect(isConvexCounterclockwise(cell.quad)).toBe(true);
		for (const [i, side] of cell.sides.entries()) {
			if (side.neighbour === null) {
				expect(boundary.has(side.edge ?? '')).toBe(true);
				expect(side.frontage).toBe(input.frontage.includes(side.edge ?? ''));
				expect(side.court ?? false).toBe(input.courtEdges?.includes(side.edge ?? '') ?? false);
				continue;
			}
			const across = required(cells.get(side.neighbour), 'neighbouring cell');
			const next = (i + 1) % cell.quad.length;
			const j = across.cornerIds.indexOf(cell.cornerIds[next]);
			expect(j).toBeGreaterThanOrEqual(0);
			const after = (j + 1) % across.quad.length;
			expect(across.cornerIds[after]).toBe(cell.cornerIds[i]);
			expect(across.quad[j]).toEqual(cell.quad[next]);
			expect(across.quad[after]).toEqual(cell.quad[i]);
			expect(across.sides[j]).toEqual({ neighbour: cell.id, edge: null, frontage: false });
		}
	}
	return space;
}

test('mismatched strip grids share reciprocal sides through the convex fallback seams', () => {
	const input = parcel(splitRing, [4, 5]);
	const space = checkStripSides(input);
	expect(area(space)).toBeCloseTo(shoelace(splitRing), 8);
	const part = (id: string) => id.split('/strip/')[0];
	expect(new Set(space.cells.map(({ id }) => part(id))).size).toBeGreaterThan(1);
	expect(
		space.cells.some(
			({ id, sides }) =>
				sides.filter(({ neighbour }) => neighbour !== null && part(neighbour) !== part(id)).length >
				1
		)
	).toBe(true);
	const [first, ...rest] = input.corners;
	expect(createStripSpace({ ...input, corners: [...rest, first] })).toEqual(space);
});

test('large convex parts share a 48-cell parcel budget', () => {
	const ring = notchedRing.map(([x, y]): Vec2 => [x * 100, y * 100]);
	const space = createStripSpace(parcel(ring));
	expect(space.cells.length).toBeLessThanOrEqual(48);
	expect(space.cells.length).toBeGreaterThan(10);
	expect(area(space)).toBeCloseTo(shoelace(ring), 6);
});

test('rear corner snapping counts toward the strip budget on a convex parcel', () => {
	const rear = Array.from({ length: 38 }, (_, i): Vec2 => {
		const x = 500 * (1 - i / 37);
		return [x, 400 + (x * (500 - x)) / 2500];
	});
	const ring: Vec2[] = [[0, 0], [500, 0], ...rear];
	const space = createStripSpace(parcel(ring));
	expect(space.cells.length).toBeLessThanOrEqual(48);
	expect(space.cells.every(({ id }) => !id.includes('/part/'))).toBe(true);
	expect(area(space)).toBeCloseTo(shoelace(ring), 7);
});

test('rejects a parcel requiring more than 48 convex pieces', () => {
	const teeth = Array.from({ length: 49 }, (_, i): Vec2[] => {
		const x = 4 * (49 - i);
		return [
			[x, 8],
			[x - 2, 8],
			[x - 2, 4],
			[x - 4, 4]
		];
	}).flat();
	const ring: Vec2[] = [[0, 0], [196, 0], ...teeth];
	expect(() => createStripSpace(parcel(ring))).toThrow(
		'Parcel convex parts exceed the strip cell budget'
	);
});
