import { expect, test } from 'bun:test';
import { createDrawMesh, readBoundaryEdges, readCreaseEdges, readShapeArrays } from './index';

test('packs the reference extrusion and crease order into deterministic drawing buffers', () => {
	const shape = {
		kind: 'prism',
		polygon: [
			[-23.125, 7],
			[8, 7],
			[8, 20],
			[1, 11],
			[-23.125, 20]
		],
		base: -7,
		top: 4.125
	} as const;
	const source = readShapeArrays(shape, () => [3, 4, 0, 1, 2, 3, 3, 0, 1]);
	const { positions, normals, indices } = createDrawMesh(source, true);
	const { segments, fronts, backs } = readCreaseEdges(source.positions, source.indices, {
		dot: Math.cos((50 * Math.PI) / 180),
		perMeter: 10_000
	});
	expect(
		new Bun.CryptoHasher('sha256')
			.update(positions)
			.update(indices)
			.update(normals)
			.update(segments)
			.update(fronts)
			.update(backs)
			.digest('hex')
	).toBe('f77ae3587fd04f957f96e24928dc7be1b5e8b47e6531028b467ee684c168495c');
});

test('welds colliding coordinate hashes exactly and keeps per-cell rims and crease groups', () => {
	// The two copies of the diagonal weld at the authored resolution despite signed zero.
	const positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, -0.00004, 0, 0, 1, 1, 0, 0, 1, 0];
	const indices = [0, 1, 2, 3, 4, 5];
	const vertices: number[] = [];
	const faces = { fronts: [] as number[], backs: [] as number[] };
	const options = { dot: 0.5, perMeter: 10_000, vertices, faces };
	const joined = readCreaseEdges(positions, indices, options);
	expect(joined.vertices).toEqual([0, 1, 1, 2, 4, 5, 5, 3]);
	expect(faces.fronts).toEqual([0, 1, 2, 0, 1, 2, 3, 4, 5, 3, 4, 5]);
	expect(faces.backs).toEqual(faces.fronts);
	expect(
		readCreaseEdges(positions, indices, {
			dot: options.dot,
			perMeter: options.perMeter,
			groups: [3, 6]
		}).segments
	).toHaveLength(36);
	expect(
		readBoundaryEdges(positions, indices, { perMeter: options.perMeter, perCell: false }).segments
	).toHaveLength(24);
	expect(
		readBoundaryEdges(positions, indices, { perMeter: options.perMeter, perCell: true }).segments
	).toHaveLength(30);

	// Multiplication by the quantization factor puts these vertices 2^32 cells apart.
	// Math.imul truncates those high bits, so equality must still compare the full coordinates.
	const distant = 2 ** 32 / options.perMeter;
	const separated = [0, 0, 0, 1, 0, 0, 0, 1, 0, distant, 0, 0, distant + 1, 0, 0, distant, 1, 0];
	expect(
		readBoundaryEdges(separated, indices, { perMeter: options.perMeter, perCell: false }).segments
	).toHaveLength(36);
});

test('rejects invalid crease group ends before writing edges or provenance', () => {
	const positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
	const indices = [0, 1, 2, 0, 2, 3];
	for (const groups of [
		[1, 6],
		[3, 7],
		[3, -1],
		[3, 4.5],
		[6, 3],
		[3, Infinity],
		[3, NaN]
	]) {
		const vertices: number[] = [];
		const faces = { fronts: [] as number[], backs: [] as number[] };
		expect(() =>
			readCreaseEdges(positions, indices, { dot: 0.5, perMeter: 10_000, groups, vertices, faces })
		).toThrow(RangeError);
		expect(vertices).toEqual([]);
		expect(faces).toEqual({ fronts: [], backs: [] });
	}
	expect(() => readCreaseEdges([], [], { dot: 0.5, perMeter: 10_000, groups: [1] })).toThrow(
		RangeError
	);
});
