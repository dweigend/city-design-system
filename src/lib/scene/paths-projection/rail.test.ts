import { expect, test } from 'bun:test';
import { distance, measurePointSegmentDistance, type Vec2, type Vec3 } from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';
import {
	createLevelTransitLine,
	railDeckThicknessM,
	type RailAlignment
} from '../../domain/transit-line';
import { projectTransitLine } from './index';

const frame = {
	toLocal: (x: number, y: number): Vec2 => [-y, x],
	footprint: { width: 1000, depth: 1000 }
};
const directFrame = { ...frame, toLocal: (x: number, y: number): Vec2 => [x, y] };
const epsilon = 1e-8;

function onTop({ positions, indices }: MeshShape, [x, y, z]: Vec3) {
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = indices.slice(i, i + 3).map((vertex) => vertex * 3);
		if ([a, b, c].some((vertex) => Math.abs(positions[vertex + 2] - z) > epsilon)) continue;
		const sides = [
			[a, b],
			[b, c],
			[c, a]
		].map(
			([from, to]) =>
				(positions[to] - positions[from]) * (y - positions[from + 1]) -
				(positions[to + 1] - positions[from + 1]) * (x - positions[from])
		);
		if (sides.every((value) => value >= -epsilon) || sides.every((value) => value <= epsilon))
			return true;
	}
	return false;
}

function terminal(deck: MeshShape, point: Vec3, next: Vec3) {
	const { positions, indices } = deck;
	const direction = [next[0] - point[0], next[1] - point[1]];
	const cap = indices.filter((_, i) => {
		const first = i - (i % 3);
		return indices.slice(first, first + 3).every((vertex) => {
			const k = vertex * 3;
			return (
				Math.abs(
					(positions[k] - point[0]) * direction[0] + (positions[k + 1] - point[1]) * direction[1]
				) < epsilon
			);
		});
	});
	expect(cap).toHaveLength(6);
	const rim = [...new Set(cap)].map((id): Vec3 => {
		const i = id * 3;
		return [positions[i], positions[i + 1], positions[i + 2]];
	});
	expect(rim).toHaveLength(4);
	const top = rim.filter((vertex) => vertex[2] === point[2]);
	expect(top).toHaveLength(2);
	expect((top[0][0] + top[1][0]) / 2).toBeCloseTo(point[0], 8);
	expect((top[0][1] + top[1][1]) / 2).toBeCloseTo(point[1], 8);
	for (const corner of rim.filter((vertex) => vertex[2] !== point[2]))
		expect(point[2] - corner[2]).toBeCloseTo(railDeckThicknessM, 8);
}

const left: RailAlignment = [
	[-240, 0],
	[-120, 26],
	[0, 40],
	[120, 26],
	[240, 0]
];
const right: RailAlignment = [
	[-240, 0],
	[-120, -26],
	[0, -40],
	[120, -26],
	[240, 0]
];
const reverse: RailAlignment = [
	[-240, -22],
	[-120, -38],
	[0, 0],
	[120, 38],
	[240, 22]
];
const project = ([x, y, z]: Vec3): Vec3 => [...frame.toLocal(x, y), z];
const xy = ([x, y]: Vec2 | Vec3): Vec2 => [x, y];

function liesOnAlignment(point: Vec2, alignment: RailAlignment) {
	return alignment
		.slice(1)
		.some((end, i) => measurePointSegmentDistance(point, alignment[i], end) < epsilon);
}

for (const [name, alignment] of Object.entries({ left, right, reverse })) {
	test(`surveys the drawn ${name} curve through both terminals, the bearings and a station dock`, () => {
		const [, , [, bendY]] = alignment;
		const probes: Vec2[] = [];
		const line = createLevelTransitLine({
			alignments: [alignment],
			readGround: () => ({ heightM: 2, dryClearanceM: 10 }),
			readSpanUpperM(start, end) {
				probes.push(start, end);
				return 2;
			},
			anchors: [{ id: 'offset', point: [0, bendY + 10] }],
			catchments: [{ id: 'dock', approaches: [{ id: 'path', point: [0, bendY + 10] }] }],
			dockReachM: 24
		});
		if (!line) throw new Error('Expected a feasible alignment');
		expect(line.points.map(xy)).toEqual([...alignment]);
		expect(line.minimumRadiusM).toBeGreaterThan(180);
		expect(line.lengthM).toBeGreaterThan(distance(alignment[0], alignment[alignment.length - 1]));
		expect(line.piers.some(({ anchorId }) => anchorId === 'offset')).toBe(true);
		const { object, drawables } = projectTransitLine(line, frame);
		const deck = object.parts.find(({ slot }) => slot === 'rail-guideway')?.shape;
		const piers = object.parts.find(({ slot }) => slot === 'rail-piers')?.shape;
		const platform = object.parts.find(({ slot }) => slot === 'rail-stations')?.shape;
		if (deck?.kind !== 'mesh' || piers?.kind !== 'mesh' || platform?.kind !== 'mesh')
			throw new Error('Expected deck, bearing and station meshes');

		const points = line.points.map(project);
		terminal(deck, points[0], points[1]);
		terminal(deck, points[points.length - 1], points[points.length - 2]);
		const stroke = drawables.find(({ id }) => id === 'rail-guideway')?.strokeSegments;
		expect(stroke?.filter((_, i) => i % 3 !== 2)).toEqual(
			points.slice(1).flatMap((point, i) => [...xy(points[i]), ...xy(point)])
		);
		for (const point of probes) {
			expect(liesOnAlignment(point, alignment)).toBe(true);
			expect(onTop(deck, project([...point, 9]))).toBe(true);
		}
		for (const { top, base } of line.piers) {
			expect(onTop(deck, project(top))).toBe(true);
			expect(onTop(piers, project(top))).toBe(true);
			const [x, y, z] = project(base);
			expect(
				piers.positions.some(
					(value, i, coordinates) =>
						i % 3 === 0 &&
						coordinates[i + 2] === z &&
						Math.hypot(value - x, coordinates[i + 1] - y) < 1
				)
			).toBe(true);
		}
		const station = line.stations[0];
		expect(station.approachId).toBe('path');
		const contact = project(station.position);
		expect(object.anchors.find(({ name }) => name === 'dock')?.position).toEqual(contact);
		expect(onTop(platform, contact)).toBe(true);
		expect(onTop(deck, contact)).toBe(true);
		expect(liesOnAlignment(xy(station.position), alignment)).toBe(true);
	});
}

test('rejects non-finite terrain-derived projection inputs even outside the footprint', () => {
	const line = createLevelTransitLine({
		alignments: [left],
		readGround: () => ({ heightM: 0, dryClearanceM: 3 }),
		readSpanUpperM: () => 0,
		catchments: [{ id: 'dock', approaches: [{ id: 'path', point: [0, 40] }] }],
		dockReachM: 25
	});
	if (!line) throw new Error('Expected a feasible alignment');
	const [, second, ...rest] = line.points;
	const invalid: Vec3 = [900, 0, NaN];
	const variants: (typeof line)[] = [
		{ ...line, points: [invalid, second, ...rest] },
		{ ...line, piers: [{ ...line.piers[0], base: invalid }] },
		{ ...line, stations: [{ ...line.stations[0], position: invalid }] }
	];
	for (const variant of variants)
		expect(() => projectTransitLine(variant, directFrame)).toThrow(RangeError);
});
