import { defaults } from '../../../config/valley-projection';
import type { Vec3 } from '../../core/geometry';
import { createDrainageGrid } from '../../domain/valley';
import { landscape, type Drawable } from '../surface';
import { mesh } from './water';

type Segment = [Vec3, Vec3];

function arrow(from: Vec3, to: Vec3): Segment[] {
	const { drainageArrowHeadRatio: head, drainageArrowTailInsetRatio: inset } = defaults;
	const [dx, dy, dz] = to.map((value, i) => value - from[i]);
	const start: Vec3 = [from[0] + dx * inset, from[1] + dy * inset, from[2] + dz * inset];
	const tip: Vec3 = [to[0] - dx * inset, to[1] - dy * inset, to[2] - dz * inset];
	const [x, y, z] = tip;
	return [
		[start, tip],
		[[x - head * (dx - dy), y - head * (dy + dx), z], tip],
		[[x - head * (dx + dy), y - head * (dy - dx), z], tip]
	];
}

/** Projects a square bed (meters, row-major from the southwest) and its receiver arrows.
 * Line weights distinguish individual runoff from accumulated flow. Invalid grids throw. */
export function projectDrainageGrid(heights: readonly number[], spacing: number): Drawable[] {
	const { receiver, area } = createDrainageGrid(heights, spacing);
	const side = Math.sqrt(heights.length);
	const radius = ((side - 1) * spacing) / 2;
	const point = (
		index: number,
		lift = /* Exact arithmetic: unraised ground vertices. */ 0
	): Vec3 => [
		(index % side) * spacing - radius,
		Math.floor(index / side) * spacing - radius,
		heights[index] + lift
	];
	const ground = mesh();
	const runoff: number[] = [];
	const channels: number[] = [];
	for (const [i, next] of receiver.entries()) {
		ground.positions.push(...point(i));
		if (i % side < side - 1 && i + side < heights.length)
			ground.indices.push(i, i + 1, i + side + 1, i, i + side + 1, i + side);
		if (next < 0) continue;
		const lift = defaults.drainageArrowLiftM;
		const segments =
			area[i] >= defaults.drainageChannelAreaRatio * spacing ** 2 ? channels : runoff;
		segments.push(
			...arrow(point(i, lift), point(next, lift)).flat(
				/* Exact arithmetic: flatten each segment and its two vectors. */ 2
			)
		);
	}
	return [
		{ id: 'catchment-bed', shape: ground, color: landscape.ground.color, finish: 'matte' },
		...[
			{ id: 'runoff', strokeSegments: runoff, width: defaults.drainageRunoffStrokePx },
			{ id: 'channels', strokeSegments: channels, width: defaults.drainageChannelStrokePx }
		]
			.filter(({ strokeSegments }) => strokeSegments.length)
			.map(({ id, strokeSegments, width }): Drawable => ({
				id,
				shape: mesh(),
				...landscape.drainage,
				preserveColor: true,
				fillVisible: false,
				strokeSegments,
				stroke: {
					color: landscape.drainage.color,
					width,
					opacity: /* Exact arithmetic: opaque arrow strokes. */ 1
				}
			}))
	];
}
