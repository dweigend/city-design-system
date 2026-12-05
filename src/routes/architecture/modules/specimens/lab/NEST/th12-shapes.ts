import type { Vec2 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { th12, type Box, type Rect, type Token } from './th12-config';

/** An axis-aligned coloured block of the th-12 core. */
export function block(id: string, color: Token, [min, max]: Box): Drawable {
	return {
		id: `th12-${id}`,
		color,
		finish: 'matte',
		shape: {
			kind: 'box',
			center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
			size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
			rotation: 0
		}
	};
}

function circle([cx, cy]: Vec2, radiusM: number): Vec2[] {
	const n = th12.roundSides;
	return Array.from({ length: n }, (_, i): Vec2 => {
		const angle = (2 * Math.PI * i) / n;
		return [cx + radiusM * Math.cos(angle), cy + radiusM * Math.sin(angle)];
	});
}

/** A round post, bollard or ball slice of the core. */
export function round(
	id: string,
	color: Token,
	at: Vec2,
	radiusM: number,
	base: number,
	top: number
): Drawable {
	return {
		id: `th12-${id}`,
		color,
		finish: 'matte',
		shape: { kind: 'prism', polygon: circle(at, radiusM), base, top }
	};
}

export /** The rectangles of `outer` left after cutting the holes, merged along u per row. */
function subtractHoles(outer: Rect, holes: readonly Rect[]): Rect[] {
	const cuts = (a: 0 | 2) =>
		[...new Set([outer[a], outer[a + 1], ...holes.flatMap((hole) => [hole[a], hole[a + 1]])])]
			.filter((value) => value >= outer[a] && value <= outer[a + 1])
			.sort((p, q) => p - q);
	const us = cuts(0);
	const vs = cuts(2);
	const rects: Rect[] = [];
	for (let j = 0; j + 1 < vs.length; j++) {
		let start: number | undefined;
		for (let i = 0; i + 1 < us.length; i++) {
			const u = (us[i] + us[i + 1]) / 2;
			const v = (vs[j] + vs[j + 1]) / 2;
			const solid = !holes.some(([u0, u1, v0, v1]) => u > u0 && u < u1 && v > v0 && v < v1);
			if (solid) start ??= us[i];
			if ((!solid || i + 2 === us.length) && start !== undefined) {
				rects.push([start, solid ? us[i + 1] : us[i], vs[j], vs[j + 1]]);
				start = undefined;
			}
		}
	}
	return rects;
}

export /** An open-fronted shadow box projecting toward −y from the wall at its rear face. */
function hollowBox(id: string, color: Token, inner: Token, [min, max]: Box): Drawable[] {
	const t = th12.hollowWallM;
	const [x0, y0, z0] = min;
	const [x1, y1, z1] = max;
	return [
		block(`${id}-top`, color, [
			[x0, y0, z1 - t],
			[x1, y1, z1]
		]),
		block(`${id}-bottom`, color, [
			[x0, y0, z0],
			[x1, y1, z0 + t]
		]),
		block(`${id}-left`, color, [
			[x0, y0, z0 + t],
			[x0 + t, y1, z1 - t]
		]),
		block(`${id}-right`, color, [
			[x1 - t, y0, z0 + t],
			[x1, y1, z1 - t]
		]),
		block(`${id}-back`, inner, [
			[x0 + t, y1 - th12.backPanelM, z0 + t],
			[x1 - t, y1, z1 - t]
		])
	];
}
