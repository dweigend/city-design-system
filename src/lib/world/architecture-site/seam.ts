import { defaults } from '../../../config/architecture-site';
import type { Vec2, Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { createPlanarTopology } from '../../core/topology';
import type { FineCell, Parcel } from '../../domain/cell-space';
import type { StructuralColumn } from '../../domain/city-volume';
import { readGroundSurface } from './ground';

type Corner = Parcel['corners'][number];
type Point = StructuralColumn['corners'][number];
export type Part = { cell: FineCell; parcel: Parcel; keys: string[] };
export type Span = { part: Part; side: number; from: number; to: number };
export type Edge = { parcel: Parcel; a: Corner; b: Corner; spans: Span[] };

/** A named shared parcel edge with mismatched endpoints or subdivisions. */
export class ParcelSeamError extends RangeError {}

type Cut = { t: number; bind?: (index: number) => void };
type RingEdits = { aliases: Map<string, Point>; inserts: Map<Span, readonly Point[]> };

const tolerance = defaults.seamParameterTolerance;
const spanStart = /* Exact arithmetic: start of a unit interval. */ 0;
const spanEnd = /* Exact arithmetic: end of a unit interval. */ 1;

function verifyCoverage({ spans }: Edge, key: string) {
	let end = 0;
	for (const { from, to } of spans.toSorted((a, b) => a.from - b.from)) {
		if (Math.abs(from - end) > tolerance || to <= from)
			throw new ParcelSeamError(`Invalid subdivision intervals on carrier edge ${key}`);
		end = to;
	}
	if (Math.abs(end - 1) > tolerance)
		throw new ParcelSeamError(`Incomplete subdivision on carrier edge ${key}`);
}

function readCuts(owners: readonly Edge[], key: string) {
	const cuts: Cut[] = [{ t: spanStart }, { t: spanEnd }];
	const intervals = new Map<Span, [number, number]>();
	for (const edge of owners) {
		verifyCoverage(edge, key);
		const forward = edge.a.id < edge.b.id;
		const orient = (t: number) => Math.max(spanStart, Math.min(spanEnd, forward ? t : spanEnd - t));
		for (const span of edge.spans) {
			const endpoints: [number, number] = [spanStart, spanStart];
			intervals.set(span, endpoints);
			cuts.push(
				{ t: orient(span.from), bind: (index) => (endpoints[0] = index) },
				{ t: orient(span.to), bind: (index) => (endpoints[1] = index) }
			);
		}
	}
	const stops: number[] = [];
	for (const { t, bind } of cuts.sort((a, b) => a.t - b.t)) {
		if (!stops.length || t - stops[stops.length - 1] > tolerance) stops.push(t);
		bind?.(stops.length - 1);
	}
	stops[stops.length - 1] = 1;
	return { stops, intervals };
}

function terrainPoint(corner: Corner, ground: ReadonlyMap<string, number>): Vec3 {
	return [...corner.position, required(ground.get(corner.id), 'carrier corner elevation')];
}

function interpolate(a: Vec3, b: Vec3, t: number): Vec3 {
	return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}

function bindSpan(
	span: Span,
	[from, to]: [number, number],
	points: readonly Point[],
	{ aliases, inserts }: RingEdits,
	key: string
) {
	const { part, side } = span;
	const start = part.keys[side];
	const end = part.keys[(side + 1) % part.keys.length];
	for (const [id, point] of [
		[start, points[from]],
		[end, points[to]]
	] as const) {
		const prior = aliases.get(id);
		if (prior && prior.id !== point.id)
			throw new ParcelSeamError(`Conflicting seam address on ${key}`);
		aliases.set(id, point);
	}
	inserts.set(span, from < to ? points.slice(from + 1, to) : points.slice(to + 1, from).reverse());
}

/** Unions both parcels' oriented edge cuts and inserts every missing point into the opposite ring. */
function conformCarrierEdge(
	key: string,
	owners: readonly Edge[],
	ground: ReadonlyMap<string, number>,
	edits: RingEdits
) {
	const [{ a, b }, opposite] = owners;
	if (opposite && (a.id !== opposite.b.id || b.id !== opposite.a.id))
		throw new ParcelSeamError(`Carrier seam ${key} must have opposite orientation`);
	const [start, end] = a.id < b.id ? [a, b] : [b, a];
	const startAt = terrainPoint(start, ground);
	const endAt = terrainPoint(end, ground);
	const { stops, intervals } = readCuts(owners, key);
	const points = stops.map((t, i): Point => {
		if (t === 0) return { id: encodeKey(['parcel-corner', start.id]), position: startAt };
		if (t === 1) return { id: encodeKey(['parcel-corner', end.id]), position: endAt };
		return { id: encodeKey(['parcel-seam', key, i]), position: interpolate(startAt, endAt, t) };
	});
	for (const [span, endpoints] of intervals) bindSpan(span, endpoints, points, edits, key);
}

/** Reads the parameter on an already identified, oriented edge. */
export function edgeParameter([x, y]: Vec2, [ax, ay]: Vec2, [bx, by]: Vec2) {
	const dx = bx - ax;
	const dy = by - ay;
	return ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
}

/** Adapts the conformed carrier rings to the shared structural lattice input. */
export function conformColumns(
	parts: readonly Part[],
	spans: readonly ReadonlyMap<number, Span>[],
	edges: ReadonlyMap<string, readonly Edge[]>,
	ground: ReadonlyMap<string, number>
): readonly StructuralColumn[] {
	const aliases = new Map<string, Point>();
	const inserts = new Map<Span, readonly Point[]>();
	for (const [key, owners] of edges) {
		if (owners.length > 2) throw new ParcelSeamError(`More than two parcels on seam ${key}`);
		conformCarrierEdge(key, owners, ground, { aliases, inserts });
	}
	const surfaces = new Map<string, ReturnType<typeof readGroundSurface>>();
	const rings = parts.map(({ keys, cell, parcel }, i) => {
		let heightAt = surfaces.get(parcel.id);
		if (!heightAt) {
			heightAt = readGroundSurface(parcel, ground);
			surfaces.set(parcel.id, heightAt);
		}
		const readHeight = heightAt;
		return keys
			.flatMap((id, side): readonly Point[] => {
				const span = spans[i].get(side);
				const point = cell.quad[side];
				return [
					aliases.get(id) ?? { id, position: [...point, readHeight(point)] },
					...(span ? (inserts.get(span) ?? []) : [])
				];
			})
			.filter((point, side, ring) => point.id !== ring[(side + 1) % ring.length].id);
	});
	const { faces } = createPlanarTopology(
		parts.map(({ cell }, i) => ({
			id: cell.id,
			vertexIds: rings[i].map(({ id }) => id)
		}))
	);
	return parts.map(({ cell, parcel }, i) => ({
		planCellId: cell.id,
		corners: rings[i],
		neighbors: faces[i].neighbors,
		levels: parcel.storeyCount
	}));
}
