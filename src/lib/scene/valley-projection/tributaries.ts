import { defaults } from '../../../config/valley-projection';
import type { Vec2, Vec3 } from '../../core/geometry';
import type { Reach } from '../../domain/valley';
import { createTerrainSegmentProjector } from '../terrain-grid-projection';
import type { ReachFrame } from './frame';
import type { Shape } from '../../core/object';

function clip([ax, ay, az]: Vec3, [bx, by, bz]: Vec3, halfX: number, halfY: number) {
	const dx = bx - ax;
	const dy = by - ay;
	let from = 0;
	let to = 1;
	for (const [value, delta, half] of [
		[ax, dx, halfX],
		[ay, dy, halfY]
	]) {
		if (delta === 0) {
			if (Math.abs(value) > half) return;
			continue;
		}
		const low = (-half - value) / delta;
		const high = (half - value) / delta;
		from = Math.max(from, Math.min(low, high));
		to = Math.min(to, Math.max(low, high));
	}
	if (to <= from) return;
	const point = (t: number): Vec3 => [ax + dx * t, ay + dy * t, az + (bz - az) * t];
	return [point(from), point(to)] as const;
}

// Use the regional map's terrain triangles for the minimum screen-width ink.
// A sparse terrain row can bridge across a narrow channel above its water mesh.
export function tributaryStrokes(
	reaches: readonly Reach[],
	frame: ReachFrame,
	width: number,
	scale: number,
	ground: Extract<Shape, { kind: 'mesh' }>
) {
	const traces: { a: Vec2; b: Vec2; from: number; to: number; span: number }[] = [];
	for (const { stations, trunk } of reaches) {
		if (trunk) continue;
		const local = stations.map(({ xy, water }): Vec3 => [...frame.toLocal(...xy), water * scale]);
		for (let i = 1; i < local.length; i++) {
			const clipped = clip(local[i - 1], local[i], frame.length / 2, width / 2);
			if (!clipped) continue;
			const [[ax, ay, from], [bx, by, to]] = clipped;
			const dx = bx - ax;
			const dy = by - ay;
			const span = dx * dx + dy * dy;
			if (span < defaults.valleyTributaryMinSpanSqM2) continue;
			traces.push({ a: [ax, ay], b: [bx, by], from, to, span });
		}
	}
	if (!traces.length) return [];
	const project = createTerrainSegmentProjector(
		ground,
		defaults.valleyTributaryBucketsM,
		traces.map(({ a, b }) => [a, b])
	);
	const segments: number[] = [];
	const lift = defaults.valleyTributaryLiftM * scale;
	for (const { a, b, from, to, span } of traces) {
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const points = project(a, b).map(([x, y, groundZ]): Vec3 => {
			const t = ((x - a[0]) * dx + (y - a[1]) * dy) / span;
			return [x, y, Math.max(groundZ, from + t * (to - from)) + lift];
		});
		for (let i = 1; i < points.length; i++) segments.push(...points[i - 1], ...points[i]);
	}
	return segments;
}
