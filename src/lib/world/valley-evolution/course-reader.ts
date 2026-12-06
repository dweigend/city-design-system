import type { ReachStation } from '../../domain/valley';

function blend(a: number, b: number, t: number) {
	return a + (b - a) * t;
}

function courseEdges(stations: readonly ReachStation[]) {
	return stations.slice(1).map((end, i) => {
		const [ax, ay] = stations[i].xy;
		const [bx, by] = end.xy;
		const dx = bx - ax;
		const dy = by - ay;
		return {
			ax,
			ay,
			dx,
			dy,
			lengthSquared: dx * dx + dy * dy,
			left: Math.min(ax, bx),
			right: Math.max(ax, bx),
			bottom: Math.min(ay, by),
			top: Math.max(ay, by)
		};
	});
}

export function createCourseReader(stations: readonly ReachStation[]) {
	const edges = courseEdges(stations);
	return (x: number, y: number) => {
		let index = 0;
		let share = 0;
		let side = 0;
		let distanceSquared = Infinity;
		for (let i = 0; i < edges.length; i++) {
			const { ax, ay, dx, dy, lengthSquared, left, right, bottom, top } = edges[i];
			const boundX = Math.max(0, left - x, x - right);
			const boundY = Math.max(0, bottom - y, y - top);
			if (lengthSquared === 0 || boundX * boundX + boundY * boundY >= distanceSquared) continue;
			const px = x - ax;
			const py = y - ay;
			const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared));
			const sx = px - t * dx;
			const sy = py - t * dy;
			const squared = sx * sx + sy * sy;
			if (squared >= distanceSquared) continue;
			index = i;
			share = t;
			distanceSquared = squared;
			side = Math.sign(dx * py - dy * px);
		}
		const a = stations[index];
		const b = stations[index + 1];
		return {
			index,
			share,
			side,
			distance: Math.sqrt(distanceSquared),
			atEnd: (index === 0 && share === 0) || (index === edges.length - 1 && share === 1),
			water: blend(a.water, b.water, share),
			depth: blend(a.depth, b.depth, share),
			width: blend(a.width, b.width, share)
		};
	};
}
