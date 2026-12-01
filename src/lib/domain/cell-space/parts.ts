import { defaults } from '../../../config/cell-space';
import { distance } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey, encodePair } from '../../core/ref';
import { doubleArea, mergedParts, type KeyedRing } from './split';
import { stripRings } from './strips';
import type { Parcel, ParcelCorner } from './types';

/** Identity of an inner seam between two convex parts, from one corner key to the next. */
export function seamEdgeId(from: string, to: string): string {
	return encodeKey(['seam', from, to]);
}

/** Choose the longest frontage side, then the longest outside side, then any longest side. */
function partFront(part: KeyedRing, frontage: ReadonlySet<string>): number {
	const length = (i: number) => distance(part.points[i], part.points[(i + 1) % part.points.length]);
	const sides = part.keys.map((_, i) => i);
	const fronting = sides.filter((i) => frontage.has(part.edges[i] ?? ''));
	const outer = sides.filter((i) => part.edges[i] !== null);
	const candidates = fronting.length ? fronting : outer;
	return (candidates.length ? candidates : sides).sort((a, b) => length(b) - length(a))[0];
}

function splitPart(parcel: Parcel, part: KeyedRing, id: string, front: number, budget: number) {
	const seams = new Set<string>();
	const edges = part.edges.map((edge, i) => {
		if (edge !== null) return edge;
		const seam = seamEdgeId(part.keys[i], part.keys[(i + 1) % part.keys.length]);
		seams.add(seam);
		return seam;
	});
	const corners = part.keys.map((id, i) => ({ id, position: part.points[i] }));
	const strips = stripRings(
		{ ...parcel, corners, frontage: [edges[front]] },
		id,
		(i) => edges[i],
		seams,
		budget
	);
	const keys = part.keys.map((corner) => encodeKey(['orig', corner]));
	return strips ?? [{ ...part, id, corner: id, edges, keys }];
}

type Seam = {
	start: ParcelCorner;
	end: ParcelCorner;
	cuts: Map<string, number>;
};
type SeamSide = Readonly<{ seam: Seam; forward: boolean }>;

function readSeams(parts: readonly KeyedRing[]): ReadonlyMap<string, SeamSide> {
	const sides = new Map<string, SeamSide>();
	for (const part of parts) {
		for (const [i, edge] of part.edges.entries()) {
			if (edge !== null) continue;
			const j = (i + 1) % part.keys.length;
			const [from, to] = [part.keys[i], part.keys[j]];
			const [a, b] = [i, j].map((k) => ({
				id: encodeKey(['orig', part.keys[k]]),
				position: part.points[k]
			}));
			if (a.id > b.id) continue;
			const seam = { start: a, end: b, cuts: new Map<string, number>() };
			sides.set(seamEdgeId(from, to), { seam, forward: true });
			sides.set(seamEdgeId(to, from), { seam, forward: false });
		}
	}
	return sides;
}

const seamRoundoff =
	/* Exact arithmetic: a chain fraction uses a subtraction, division and optional reversal. */ 3 *
	Number.EPSILON;

function canonicalCut(t: number, forward: boolean): number {
	const fraction = forward ? t : 1 - t;
	if (fraction <= seamRoundoff) return 0;
	if (1 - fraction <= seamRoundoff) return 1;
	return fraction;
}

function recordCuts(cell: KeyedRing, seams: ReadonlyMap<string, SeamSide>) {
	for (const [i, edge] of cell.edges.entries()) {
		const side = seams.get(edge ?? '');
		if (!side) continue;
		const span = cell.seamSpans?.[i];
		side.seam.cuts.set(cell.keys[i], canonicalCut(span?.from ?? 0, side.forward));
		side.seam.cuts.set(
			cell.keys[(i + 1) % cell.keys.length],
			canonicalCut(span?.to ?? 1, side.forward)
		);
	}
}

function seamPoint({ start, end }: Seam, t: number): ParcelCorner {
	if (t === 0) return start;
	if (t === 1) return end;
	const [x, y] = start.position;
	return {
		id: encodeKey(['seam-point', encodePair(start.id, end.id), t]),
		position: [x + t * (end.position[0] - x), y + t * (end.position[1] - y)]
	};
}

/** Unions the cut parameters of the two parts in one direction, welding arithmetic roundoff
 * from normalized chain lengths and the reversal of parameters in [0, 1]. */
function seamPoints(seam: Seam, aliases: Map<string, ParcelCorner>): readonly ParcelCorner[] {
	const points: ParcelCorner[] = [];
	let previous = -Infinity;
	for (const [key, t] of [...seam.cuts].sort((a, b) => a[1] - b[1])) {
		if (t - previous > seamRoundoff) {
			points.push(seamPoint(seam, t));
			previous = t;
		}
		aliases.set(key, points[points.length - 1]);
	}
	return points;
}

function stitch(cells: readonly KeyedRing[], seams: ReadonlyMap<string, SeamSide>): KeyedRing[] {
	const aliases = new Map<string, ParcelCorner>();
	const points = new Map<Seam, readonly ParcelCorner[]>();
	for (const cell of cells) recordCuts(cell, seams);
	for (const { seam, forward } of seams.values())
		if (forward) points.set(seam, seamPoints(seam, aliases));

	return cells.map((cell) => {
		const ring: { point: ParcelCorner; edge: string | null }[] = [];
		for (const [i, edge] of cell.edges.entries()) {
			const start = aliases.get(cell.keys[i]) ?? { id: cell.keys[i], position: cell.points[i] };
			const side = seams.get(edge ?? '');
			ring.push({ point: start, edge: side ? null : edge });
			if (!side) continue;
			const end = required(aliases.get(cell.keys[(i + 1) % cell.keys.length]), 'seam endpoint');
			const stops = required(points.get(side.seam), 'seam points');
			const from = stops.findIndex(({ id }) => id === start.id);
			const to = stops.findIndex(({ id }) => id === end.id);
			for (const point of side.forward
				? stops.slice(from + 1, to)
				: stops.slice(to + 1, from).reverse()) {
				ring.push({ point, edge: null });
			}
		}
		// A grid cut can coincide with a chain corner within arithmetic roundoff.
		const distinct = ring.filter(
			({ point }, i) => point.id !== ring[(i + 1) % ring.length].point.id
		);
		return {
			id: cell.id,
			corner: cell.corner,
			ear: cell.ear,
			keys: distinct.map(({ point }) => point.id),
			points: distinct.map(({ point }) => point.position),
			edges: distinct.map(({ edge }) => edge)
		};
	});
}

/** Splits convex fallback parts and inserts each seam cut into the cells on both sides. */
export function partStrips(parcel: Parcel, ring: KeyedRing): readonly KeyedRing[] {
	const parts = mergedParts(ring);
	let remaining = defaults.stripMaximumCells - parts.length;
	if (remaining < 0) throw new RangeError('Parcel convex parts exceed the strip cell budget');

	const frontage = new Set(parcel.frontage);
	const areas = parts.map(({ points }) => doubleArea(points));
	const areasRemaining = areas.slice();
	for (let i = areas.length - 1; i > 0; i -= 1) areasRemaining[i - 1] += areasRemaining[i];
	const cells = parts.flatMap((part, i) => {
		// Reserve one cell per part. Divide extra cells by area and pass unused slots onward.
		const budget = 1 + Math.round(remaining * (areas[i] / areasRemaining[i]));
		const cells = splitPart(
			parcel,
			part,
			`${ring.id}/part/${i}`,
			partFront(part, frontage),
			budget
		);
		remaining -= cells.length - 1;
		return cells;
	});
	return stitch(cells, readSeams(parts));
}
