import { defaults } from '../../../config/valley-projection';
import type { Vec3 } from '../../core/geometry';

type Crossing = { across: number; water: number };

type Span = readonly [Crossing, Crossing];

function firstStation(stations: readonly number[], minimum: number) {
	let from = 0;
	let to = stations.length;
	while (from < to) {
		const middle = Math.floor((from + to) / 2);
		if (stations[middle] < minimum) from = middle + 1;
		else to = middle;
	}
	return from;
}

/** Bins each edge into only the sorted stations it crosses. Keep polygon and
 * edge order so equal across-coordinates resolve as in the original stable sort. */
export function sectionCutsByStation(
	polygons: readonly (readonly Vec3[])[],
	stations: readonly number[]
) {
	const spans = stations.map((): Span[] => []);
	const crossings = stations.map((): Crossing[] => []);
	const tolerance = defaults.valleySectionEdgeToleranceM;
	for (const polygon of polygons) {
		const touched: number[] = [];
		for (let i = 0; i < polygon.length; i++) {
			const [ax, ay, az] = polygon[i];
			const [bx, by, bz] = polygon[(i + 1) % polygon.length];
			const high = Math.max(ax, bx) + tolerance;
			for (
				let row = firstStation(stations, Math.min(ax, bx) - tolerance);
				row < stations.length && stations[row] <= high;
				row++
			) {
				const t = ax === bx ? 0 : (stations[row] - ax) / (bx - ax);
				const point = { across: ay + t * (by - ay), water: az + t * (bz - az) };
				const edges = crossings[row];
				if (!edges.length) touched.push(row);
				edges.push(point);
			}
		}
		for (const row of touched) {
			const edges = crossings[row];
			edges.sort((a, b) => a.across - b.across);
			const a = edges[0];
			const b = edges[edges.length - 1];
			if (b.across - a.across > defaults.valleySectionSpanToleranceM) spans[row].push([a, b]);
			edges.length = /* Exact arithmetic: clear the station for the next polygon. */ 0;
		}
	}
	return spans.map(sampleSpans);
}

function sampleSpans(spans: Span[]) {
	spans.sort(([a], [b]) => a.across - b.across);
	const merged: [Crossing, Crossing][] = [];
	for (const [a, b] of spans) {
		const last = merged.at(-1);
		if (!last || a.across - last[1].across > defaults.valleySectionSpanToleranceM)
			merged.push([a, b]);
		else if (b.across > last[1].across) last[1] = b;
	}
	return merged.flatMap(([a, b]) => {
		const span = b.across - a.across;
		const count = Math.max(
			defaults.valleySectionMinSubdivisions,
			Math.min(
				defaults.valleySectionMaxSubdivisions,
				Math.ceil(span / defaults.valleySectionTargetStepM)
			)
		);
		return Array.from({ length: count + 1 }, (_, i) => ({
			across: a.across + (i * span) / count,
			water: a.water + (i * (b.water - a.water)) / count,
			bank: i === 0 || i === count,
			bankSide:
				i === 0
					? /* Exact arithmetic: lower bank side sign. */ (-1 as const)
					: i === count
						? /* Exact arithmetic: upper bank side sign. */ (1 as const)
						: /* Exact arithmetic: interior sample has no side. */ (0 as const)
		}));
	});
}
