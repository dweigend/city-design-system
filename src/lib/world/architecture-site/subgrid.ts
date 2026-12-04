import { defaults } from '../../../config/architecture-site';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey, encodePair } from '../../core/ref';
import {
	createSubgridSpace,
	parcelEdgeId,
	type CellSubgridOptions,
	type FineCell,
	type Parcel
} from '../../domain/cell-space';
import type { StructuralColumn } from '../../domain/city-volume';

type Corner = Parcel['corners'][number];
type Part = { cell: FineCell; parcel: Parcel; keys: string[] };
type Span = { part: Part; side: number; from: number; to: number };
type Edge = { parcel: Parcel; a: Corner; b: Corner; spans: Span[] };

/** A named shared parcel edge with mismatched endpoints or subdivisions. */
export class ParcelSeamError extends RangeError {}

function edgesOf(parcels: readonly Parcel[]) {
	const edges = new Map<string, Edge[]>();
	const byParcel = new Map<string, Map<string, Edge>>();
	const corners = new Map<string, Vec2>();
	for (const parcel of parcels) {
		if (byParcel.has(parcel.id)) throw new RangeError(`Duplicate parcel ${parcel.id}`);
		const own = new Map<string, Edge>();
		byParcel.set(parcel.id, own);
		for (const [i, a] of parcel.corners.entries()) {
			const b = parcel.corners[(i + 1) % parcel.corners.length];
			const at = corners.get(a.id);
			if (at && (at[0] !== a.position[0] || at[1] !== a.position[1]))
				throw new ParcelSeamError(`Conflicting position for parcel corner ${a.id}`);
			corners.set(a.id, a.position);
			const key = encodePair(a.id, b.id);
			const edge: Edge = { parcel, a, b, spans: [] };
			const owners = edges.get(key) ?? [];
			owners.push(edge);
			edges.set(key, owners);
			own.set(parcelEdgeId(a.id, b.id), edge);
		}
	}
	return { edges, byParcel };
}

function parameter([x, y]: Vec2, [ax, ay]: Vec2, [bx, by]: Vec2) {
	const dx = bx - ax;
	const dy = by - ay;
	return ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
}

const same = (a: number, b: number) => Math.abs(a - b) <= defaults.seamParameterTolerance;
const spanStart = /* Exact arithmetic: start of a unit interval. */ 0;
const spanEnd = /* Exact arithmetic: far end of a unit interval. */ 1;

function readSpans(part: Part, edges: ReadonlyMap<string, Edge>) {
	for (const [i, { edge }] of part.cell.sides.entries()) {
		const source = edge === null ? undefined : edges.get(edge);
		if (!source) continue;
		const [a, b] = [source.a.position, source.b.position];
		const from = parameter(part.cell.quad[i], a, b);
		const to = parameter(part.cell.quad[(i + 1) % part.cell.quad.length], a, b);
		source.spans.push({ part, side: i, from, to });
	}
}

function bindEdge(
	key: string,
	a: Edge,
	b: Edge,
	aliases: Map<string, string>,
	positions: Map<string, Vec2>
) {
	const { a: start, b: end } = a;
	if (start.id !== b.b.id || end.id !== b.a.id || a.parcel.baseZ !== b.parcel.baseZ)
		throw new ParcelSeamError(
			`Parcel seam ${key} must have opposite orientation and equal ground elevation`
		);
	const left = a.spans.toSorted((u, v) => u.from - v.from);
	const right = b.spans.toSorted((u, v) => v.from - u.from);
	if (!left.length || left.length !== right.length)
		throw new ParcelSeamError(`Uneven subdivisions on parcel seam ${key}`);

	const seamKey = (i: number) => {
		if (i === 0) return encodeKey(['parcel-corner', start.id]);
		if (i === left.length) return encodeKey(['parcel-corner', end.id]);
		const ordinal = start.id < end.id ? i : left.length - i;
		return encodeKey(['parcel-seam', key, ordinal]);
	};
	const bind = ({ part, side }: Span, index: number, id: string) => {
		const local = part.keys[(side + index) % part.keys.length];
		const prior = aliases.get(local);
		if (prior && prior !== id) throw new ParcelSeamError(`Conflicting seam address on ${key}`);
		aliases.set(local, id);
	};
	for (const [i, l] of left.entries()) {
		const r = right[i];
		const previous = i === 0 ? spanStart : left[i - 1].to;
		if (
			l.from >= l.to ||
			r.from >= r.to ||
			!same(previous, l.from) ||
			!same(l.from, spanEnd - r.to) ||
			!same(l.to, spanEnd - r.from) ||
			(i === left.length - 1 && !same(l.to, spanEnd))
		)
			throw new ParcelSeamError(`Uneven subdivisions on parcel seam ${key}`);
		const from = seamKey(i);
		const to = seamKey(i + 1);
		bind(l, spanStart, from);
		bind(l, spanEnd, to);
		bind(r, spanEnd, from);
		bind(r, spanStart, to);
		positions.set(from, i === 0 ? start.position : l.part.cell.quad[l.side]);
		positions.set(
			to,
			i === left.length - 1 ? end.position : l.part.cell.quad[(l.side + 1) % l.part.keys.length]
		);
	}
}

function readNeighbours(parts: readonly Part[], aliases: ReadonlyMap<string, string>) {
	const keys = parts.map(({ keys }) => keys.map((id) => aliases.get(id) ?? id));
	const owners = new Map<string, string[]>();
	const edges = keys.map((ring) =>
		ring.map((id, i) => encodePair(id, ring[(i + 1) % ring.length]))
	);
	for (const [i, ring] of edges.entries())
		for (const key of ring) {
			const cells = owners.get(key) ?? [];
			if (cells.length >= 2) throw new ParcelSeamError(`More than two cells on side ${key}`);
			cells.push(parts[i].cell.id);
			owners.set(key, cells);
		}
	return { keys, edges, owners };
}

/** Adapts the registered parcel subdivisions without welding independent XY coordinates. */
export function readSubgridColumns(
	parcels: readonly Parcel[],
	variant: string,
	options: CellSubgridOptions | undefined
) {
	const { edges, byParcel } = edgesOf(parcels);
	const parts = parcels.flatMap((parcel) =>
		createSubgridSpace(parcel, variant, options).cells.map((cell): Part => ({
			cell,
			parcel,
			keys: cell.cornerIds.map((id) => encodeKey(['fine-corner', parcel.id, id]))
		}))
	);
	for (const part of parts) readSpans(part, required(byParcel.get(part.parcel.id), 'parcel sides'));

	const aliases = new Map<string, string>();
	const positions = new Map<string, Vec2>();
	for (const [key, owners] of edges) {
		if (owners.length > 2) throw new ParcelSeamError(`More than two parcels on seam ${key}`);
		if (owners.length === 2) bindEdge(key, owners[0], owners[1], aliases, positions);
	}
	const { keys, edges: cellEdges, owners } = readNeighbours(parts, aliases);
	const columns = parts.map(({ cell, parcel }, i): StructuralColumn => ({
		planCellId: cell.id,
		corners: keys[i].map((id, k) => {
			const [x, y] = positions.get(id) ?? cell.quad[k];
			return { id, position: [x, y, parcel.baseZ] };
		}),
		neighbors: cellEdges[i].map((key) => owners.get(key)?.find((id) => id !== cell.id) ?? null),
		levels: parcel.storeyCount
	}));
	const parcelsByPlanCell = new Map(parts.map(({ cell, parcel }) => [cell.id, [parcel.id]]));
	return { columns, parcelsByPlanCell };
}
