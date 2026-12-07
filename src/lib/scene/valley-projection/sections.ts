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
	const crossings = new Array<[Crossing, Crossing] | undefined>(stations.length);
	const tolerance = defaults.valleySectionEdgeToleranceM;
	for (const polygon of polygons) {
		const touched: number[] = [];
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i];
			const b = polygon[i + 1 === polygon.length ? 0 : i + 1];
			const ax = a[0];
			const bx = b[0];
			const high = Math.max(ax, bx) + tolerance;
			for (
				let row = firstStation(stations, Math.min(ax, bx) - tolerance);
				row < stations.length && stations[row] <= high;
				row++
			) {
				const t = ax === bx ? 0 : (stations[row] - ax) / (bx - ax);
				const point = { across: a[1] + t * (b[1] - a[1]), water: a[2] + t * (b[2] - a[2]) };
				const edges = crossings[row];
				if (edges) {
					// Match a stable sort's first minimum and last maximum on a tie.
					if (point.across < edges[0].across) edges[0] = point;
					if (point.across >= edges[1].across) edges[1] = point;
				} else {
					touched.push(row);
					crossings[row] = [point, point];
				}
			}
		}
		for (const row of touched) {
			const edges = crossings[row];
			if (!edges) continue;
			const [a, b] = edges;
			if (b.across - a.across > defaults.valleySectionSpanToleranceM) spans[row].push([a, b]);
			crossings[row] = undefined;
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
