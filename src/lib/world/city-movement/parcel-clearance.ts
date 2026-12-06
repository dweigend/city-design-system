import type { Vec2 } from '../../core/geometry';
import { createPolygonIndex } from '../../core/polygon-index';
import type { Parcel } from '../../domain/parcels';

const minimumRingSize = /* Exact arithmetic: a polygon has at least three vertices. */ 3;

type Ring = readonly Vec2[];

function contains(ring: Ring, [x, y]: Vec2) {
	let inside = false;
	for (let i = 0; i < ring.length; i++) {
		const [ax, ay] = ring[i];
		const [bx, by] = ring[(i + 1) % ring.length];
		if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
	}
	return inside;
}

function side([x, y]: Vec2, [u, v]: Vec2, [p, q]: Vec2) {
	return (u - x) * (q - y) - (v - y) * (p - x);
}

function crosses(a: Vec2, b: Vec2, ring: Ring) {
	for (let i = 0; i < ring.length; i++) {
		const c = ring[i];
		const d = ring[(i + 1) % ring.length];
		if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
	}
	return false;
}

type Box = { minX: number; minY: number; maxX: number; maxY: number };
type ParcelBox = Box & { parcel: Parcel };

function ringBox(ring: Ring): Box {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [x, y] of ring) {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x);
		maxY = Math.max(maxY, y);
	}
	return { minX, minY, maxX, maxY };
}

function overlaps(a: Box, b: Box) {
	return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function parcelCandidates(parcels: readonly Parcel[]) {
	const seen = new Set<string>();
	const blocks = new Map<string, ParcelBox[]>();
	for (const parcel of parcels) {
		const { id, blockId, outline } = parcel;
		if (
			!id ||
			seen.has(id) ||
			outline.length < minimumRingSize ||
			outline.some((point) => !point.every(Number.isFinite))
		)
			throw new RangeError('Invalid polygon: ' + id);
		seen.add(id);
		const entry = { ...ringBox(outline), parcel };
		const block = blocks.get(blockId);
		if (block) block.push(entry);
		else blocks.set(blockId, [entry]);
	}
	const index = createPolygonIndex(
		[...blocks.values()].map((members, i) => {
			let minX = Infinity;
			let minY = Infinity;
			let maxX = -Infinity;
			let maxY = -Infinity;
			for (const box of members) {
				minX = Math.min(minX, box.minX);
				minY = Math.min(minY, box.minY);
				maxX = Math.max(maxX, box.maxX);
				maxY = Math.max(maxY, box.maxY);
			}
			const outline: Ring = [
				[minX, minY],
				[maxX, minY],
				[maxX, maxY]
			];
			return { id: String(i), outline, members };
		})
	);
	return (points: Ring, accepts: (parcel: Parcel) => boolean) => {
		const query = ringBox(points);
		return index.someCandidate(points, ({ members }) =>
			members.some((box) => overlaps(query, box) && accepts(box.parcel))
		);
	};
}

export function parcelClearance(parcels: readonly Parcel[]) {
	const someCandidate = parcelCandidates(parcels);
	return {
		point(point: Vec2) {
			return !someCandidate([point], ({ outline }) => contains(outline, point));
		},
		segment(a: Vec2, b: Vec2, originToleranceM?: number) {
			const [x, y] = a;
			const [u, v] = b;
			const length = Math.hypot(u - x, v - y);
			if (length === 0) return true;
			// Published frontage follows the ideal reserve within the plan's quantization tolerance.
			const t = originToleranceM === undefined ? 0 : Math.min(1, originToleranceM / length);
			const start: Vec2 = [x + (u - x) * t, y + (v - y) * t];
			const middle: Vec2 = [(start[0] + u) / 2, (start[1] + v) / 2];
			return !someCandidate(
				[a, b],
				({ outline }) => contains(outline, middle) || crosses(start, b, outline)
			);
		},
		footprint(ring: Ring) {
			return !someCandidate(
				ring,
				({ outline }) =>
					ring.some((point) => contains(outline, point)) ||
					outline.some((point) => contains(ring, point)) ||
					ring.some((point, i) => crosses(point, ring[(i + 1) % ring.length], outline))
			);
		}
	};
}
