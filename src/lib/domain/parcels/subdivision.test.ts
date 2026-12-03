import { expect, test } from 'bun:test';
import { measurePolygon, type Vec2 } from '../../core/geometry';
import { readDimensionedParcelExample } from './example';
import { subdivideBlock, type BoundaryInterval, type SubdivisionInput } from './index';

function fixture(ring: readonly Vec2[], sides: readonly number[]) {
	return {
		...readDimensionedParcelExample(),
		boundary: [ring],
		intervals: sides.map((i): BoundaryInterval => {
			const from = ring[i];
			const to = ring[(i + 1) % ring.length];
			return {
				id: String(i),
				kind: 'lane',
				logicalLaneId: String(i),
				side: 'inward',
				from,
				to,
				centerline: [from, to],
				chainageM: [0, Math.hypot(to[0] - from[0], to[1] - from[1])]
			};
		})
	};
}

function accepted(input: SubdivisionInput) {
	const result = subdivideBlock(input);
	if (result.status !== 'partition') throw Error(JSON.stringify(result));
	return result;
}

test('partitions the four-sided rectangle into eight equal holdings with reciprocal intervals and legal approaches', () => {
	const input = readDimensionedParcelExample();
	const result = accepted(input);
	expect(result.lots).toHaveLength(8);
	expect(result.measures).toMatchObject({
		lotAreaM2: 2048,
		remainderAreaM2: 0,
		uncoveredM2: 0,
		outsideM2: 0,
		overlapM2: 0,
		areaVariation: 0,
		widthVariation: 0
	});
	const owners = new Map(result.lots.map((lot) => [lot.id, lot]));
	for (const { id, outline, intervals, frontage, depthM, widthM, aspect } of result.lots) {
		expect(measurePolygon(outline).area).toBe(256);
		expect([depthM, widthM, aspect]).toEqual([16, 16, 1]);
		expect(frontage?.approach.points).toHaveLength(3);
		expect(frontage?.witness).toHaveLength(4);
		for (const edge of intervals) {
			if (!edge.neighborId) continue;
			const peer = owners.get(edge.neighborId)?.intervals.find(({ id }) => id === edge.id);
			expect(peer?.neighborId).toBe(id);
			expect(peer?.points).toEqual([edge.points[1], edge.points[0]]);
		}
	}
	expect(
		JSON.stringify(subdivideBlock({ ...input, intervals: [...input.intervals].reverse() }))
	).toBe(JSON.stringify(result));
});

test('tries a frontage-perpendicular pivot when box axes miss the paired skew lanes', () => {
	const input = fixture(
		[
			[0, 0],
			[15, 0],
			[25, 10],
			[10, 10]
		],
		[1, 3]
	);
	const result = accepted({
		...input,
		tier: { ...input.tier, widthM: [12, 13], depthM: [5, 11], areaM2: [74.9, 75.1] }
	});
	for (const { areaM2 } of result.lots) expect(areaM2).toBeCloseTo(75, 10);
	const divider = result.lots[0].intervals.find(({ kind }) => kind === 'party');
	expect(divider?.points.map(([x, y]) => x + y)).toEqual([17.5, 17.5]);
});

test('uses bounded parallel frontage bands with a ledged public court and independent depth checks', () => {
	const input = fixture(
		[
			[0, 0],
			[64, 0],
			[64, 48],
			[0, 48]
		],
		[0, 1, 2, 3]
	);
	const result = accepted({
		...input,
		mode: 'frontage-strip',
		policy: { ...input.policy, courtDepthM: 16 }
	});
	expect(result.lots).toHaveLength(8);
	expect(result.remainder).toHaveLength(1);
	expect(result.measures.remainderAreaM2).toBe(1024);
	expect(result.measures.uncoveredM2).toBe(0);
});

test('keeps a bent logical lane as one qualifying frontage while fitting the portal on one segment', () => {
	const input = fixture(
		[
			[0, 0],
			[8, 0],
			[16, 1],
			[16, 16],
			[0, 16]
		],
		[0, 1]
	);
	const intervals = input.intervals.map((side, i) => ({
		...side,
		logicalLaneId: 'bent',
		chainageM: (i ? [8, 16.06225774829855] : [0, 8]) as [number, number]
	}));
	const result = accepted({
		...input,
		intervals,
		mode: 'single',
		tier: { ...input.tier, widthM: [16, 17], depthM: [9, 18], areaM2: [240, 260], setbackM: 0.5 }
	});
	expect(result.lots[0].frontage?.logicalLaneId).toBe('bent');
	expect(result.lots[0].widthM).toBeGreaterThan(16);
	expect(result.lots[0].frontage?.approach.door).not.toEqual(
		result.lots[0].frontage?.portal.position
	);
});

test('clips seeded landlocked fields with independent dimensions, aspect and conservation', () => {
	const input = fixture(
		[
			[0, 0],
			[24, 0],
			[24, 24],
			[0, 24]
		],
		[]
	);
	const request = {
		...input,
		mode: 'voronoi',
		requireLaneAccess: false,
		fieldAxis: [1, 0],
		tier: { ...input.tier, widthM: [4, 25], depthM: [4, 25], areaM2: [150, 425] }
	} as const;
	const result = accepted(request);
	expect(result.lots).toHaveLength(2);
	expect(result.lots.every(({ frontage }) => frontage === undefined)).toBe(true);
	expect(result.measures.unsnappedErrorM2).toBeLessThan(1e-4);
	expect(subdivideBlock(request)).toEqual(result);
});

test('distinguishes no lane, invalid lattice, unsupported reflex geometry and bounded search', () => {
	const input = readDimensionedParcelExample();
	expect(subdivideBlock({ ...input, intervals: [] })).toMatchObject({
		reason: 'incompatible',
		constraint: 'access'
	});
	expect(
		subdivideBlock({ ...input, policy: { ...input.policy, maxBlockExtentM: 8 } })
	).toMatchObject({ reason: 'invalid-input', constraint: 'precision' });
	expect(
		subdivideBlock(
			fixture(
				[
					[0, 0],
					[60, 0],
					[60, 30],
					[30, 30],
					[30, 60],
					[0, 60]
				],
				[0]
			)
		)
	).toMatchObject({ reason: 'unsupported-geometry', constraint: 'geometry' });
	expect(subdivideBlock({ ...input, policy: { ...input.policy, maxCandidates: 1 } })).toMatchObject(
		{ reason: 'search-exhausted', attempted: 1 }
	);
});

test('preserves an inherited 25-degree corner without exempting any new angle', () => {
	const input = fixture(
		[
			[0, 0],
			[8, 0],
			[14, 2.79784595],
			[6, 2.79784595]
		],
		[0, 2]
	);
	// The lower right and upper left corners are intentionally retained on the same holding.
	const result = accepted({
		...input,
		mode: 'single',
		tier: {
			...input.tier,
			widthM: [7, 9],
			depthM: [1, 3],
			areaM2: [20, 25],
			aspectMax: 6,
			aspectClass: 'medieval'
		}
	});
	const acute = result.lots[0].inheritedAnglesDeg.filter((angle) => angle < 30);
	expect(acute).toHaveLength(2);
	expect(acute[0]).toBeCloseTo(25, 4);
});

test('rejects excess area variation even when the candidate lots each pass their local bounds', () => {
	const input = fixture(
		[
			[0, 0],
			[30, 0],
			[30, 16],
			[0, 20]
		],
		[0]
	);
	const request: SubdivisionInput = {
		...input,
		tier: { ...input.tier, widthM: [11, 16], depthM: [15, 22], areaM2: [220, 330] },
		policy: { ...input.policy, maxCandidates: 1 }
	};
	expect(accepted(request).measures.areaVariation).toBeGreaterThan(0.01);
	expect(
		subdivideBlock({ ...request, policy: { ...request.policy, areaVariationMax: 0.01 } })
	).toMatchObject({ status: 'rejected', constraint: 'uniformity' });
});

test.each([
	[
		[0, 0],
		[60, 0],
		[60, 30],
		[30, 30],
		[30, 60],
		[0, 60]
	],
	[
		[0, 0],
		[72, 0],
		[72, 60],
		[48, 60],
		[48, 20],
		[24, 20],
		[24, 60],
		[0, 60]
	]
] as readonly (readonly Vec2[])[])(
	'partitions a reflex block through labelled skeleton faces %#',
	(...ring) => {
		const input = fixture(
			ring,
			ring.map((_, i) => i)
		);
		const request: SubdivisionInput = {
			...input,
			mode: 'skeleton',
			tier: { ...input.tier, widthM: [10, 32], depthM: [4, 45], areaM2: [35, 1200] }
		};
		const result = accepted(request);
		expect(result.lots.length).toBeGreaterThan(1);
		expect(result.measures.uncoveredM2).toBeLessThan(1e-4);
		expect(result.measures.overlapM2).toBeLessThan(1e-6);
		expect(result.lots.every(({ frontage }) => frontage !== undefined)).toBe(true);
		expect(subdivideBlock({ ...request, intervals: [...request.intervals].reverse() })).toEqual(
			result
		);
	}
);
