import type { Vec2 } from '../../../lib/core/geometry';
import { PlaceableObject, type Part } from '../../../lib/core/object';
import { readStoreyElevation, type FineCell, type Parcel } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';
import { readGeometricSides } from './sides';
import { bayKey, type Bay, type Connector, type ModuleGrid } from './study';

/** Geometry slots of the study; scene-side surfaces assign color and material. */
export const moduleSlots = [
	'plinth',
	'module',
	'unsupported',
	'ghost',
	'collar',
	'slab',
	'gangway'
] as const;

type Slot = (typeof moduleSlots)[number];

const add = ([ax, ay]: Vec2, [bx, by]: Vec2): Vec2 => [ax + bx, ay + by];
const sub = ([ax, ay]: Vec2, [bx, by]: Vec2): Vec2 => [ax - bx, ay - by];
const mul = ([x, y]: Vec2, k: number): Vec2 => [x * k, y * k];
const cross = ([ax, ay]: Vec2, [bx, by]: Vec2) => ax * by - ay * bx;

function unit(v: Vec2): Vec2 {
	const length = Math.hypot(...v);
	return length ? mul(v, 1 / length) : v;
}

/** Inward unit normal of a counterclockwise side. */
function inward(from: Vec2, to: Vec2): Vec2 {
	const [dx, dy] = unit(sub(to, from));
	return [-dy, dx];
}

/** Offsets every side of a convex counterclockwise ring inward by `distance` meters. */
export function insetRing(ring: readonly Vec2[], distance: number): Vec2[] {
	const n = ring.length;
	const lines = ring.map((point, i) => {
		const next = ring[(i + 1) % n];
		return { point: add(point, mul(inward(point, next), distance)), along: sub(next, point) };
	});
	return lines.map((line, i) => {
		const previous = lines[(i + n - 1) % n];
		const denominator = cross(previous.along, line.along);
		if (Math.abs(denominator) < Number.EPSILON) return line.point;
		const t = cross(sub(line.point, previous.point), line.along) / denominator;
		return add(previous.point, mul(previous.along, t));
	});
}

function scaleRing(ring: readonly Vec2[], ratio: number): Vec2[] {
	const centre = mul(ring.reduce(add, [0, 0]), 1 / ring.length);
	return ring.map((point) => add(centre, mul(sub(point, centre), ratio)));
}

/** The middle share of a segment, in its own direction. */
function span(from: Vec2, to: Vec2, ratio: number): [Vec2, Vec2] {
	const middle = mul(add(from, to), 1 / 2);
	return [add(middle, mul(sub(from, middle), ratio)), add(middle, mul(sub(to, middle), ratio))];
}

/** The middle share of one cell side, in ring order. */
function sideSpan(cell: FineCell, side: number, ratio: number): [Vec2, Vec2] {
	return span(cell.quad[side], cell.quad[(side + 1) % cell.quad.length], ratio);
}

/** Vertical extent of a module in its bay: on the deck, below the headroom gap. */
function moduleBounds(grid: ModuleGrid, storey: number) {
	return {
		base: readStoreyElevation(grid.space, storey) + defaults.moduleDeckThicknessM,
		top: readStoreyElevation(grid.space, storey + 1) - defaults.moduleHeadroomM
	};
}

function prism(id: string, slot: Slot, polygon: readonly Vec2[], base: number, top: number): Part {
	return { id, slot, shape: { kind: 'prism', polygon, base, top } };
}

function cellOf(grid: ModuleGrid, cellId: string) {
	const cell = grid.cells.get(cellId);
	if (!cell) throw new RangeError(`Unknown study bay ${cellId}`);
	return cell;
}

/** The displayed body of a module or growth bay: the bay ring inset by `moduleInsetM`, on its
 * deck and below the headroom gap. Picking tests the same prism. */
export function readModulePrism(grid: ModuleGrid, bay: Bay) {
	const { base, top } = moduleBounds(grid, bay.storey);
	const polygon = insetRing(cellOf(grid, bay.cellId).quad, defaults.moduleInsetM);
	return { kind: 'prism', polygon, base, top } as const;
}

function modulePart(grid: ModuleGrid, bay: Bay, slot: Slot): Part {
	return { id: `${slot}/${bayKey(bay)}`, slot, shape: readModulePrism(grid, bay) };
}

function collarPart(grid: ModuleGrid, connector: Extract<Connector, { kind: 'collar' }>): Part {
	const cell = cellOf(grid, connector.cellId);
	const [a, b] = sideSpan(cell, connector.side, defaults.collarWidthRatio);
	const normal = mul(inward(a, b), defaults.moduleInsetM * 2);
	const { base, top } = moduleBounds(grid, connector.storey);
	const middle = (base + top) / 2;
	const half = ((top - base) * defaults.collarHeightRatio) / 2;
	const ring = [sub(a, normal), sub(b, normal), add(b, normal), add(a, normal)];
	return prism(`collar/${JSON.stringify(connector)}`, 'collar', ring, middle - half, middle + half);
}

function stackCollarPart(
	grid: ModuleGrid,
	connector: Extract<Connector, { kind: 'stack-collar' }>
) {
	const ring = scaleRing(cellOf(grid, connector.cellId).quad, defaults.stackCollarRatio);
	const lower = moduleBounds(grid, connector.storey);
	const upper = moduleBounds(grid, connector.storey + 1);
	return prism(`stack/${JSON.stringify(connector)}`, 'collar', ring, lower.top, upper.base);
}

function deckPart(grid: ModuleGrid, connector: Extract<Connector, { kind: 'slab' }>): Part {
	const base = readStoreyElevation(grid.space, connector.storey);
	const ring = cellOf(grid, connector.cellId).quad;
	return prism(
		`slab/${JSON.stringify(connector)}`,
		'slab',
		ring,
		base,
		base + defaults.moduleDeckThicknessM
	);
}

/** A walkway across the empty bay between the middles of two opposite geometric sides. It ends
 * flush at the bay edges, where the neighbouring decks begin, so it never overlaps them. */
function gangwayPart(grid: ModuleGrid, connector: Extract<Connector, { kind: 'gangway' }>): Part {
	const sides = readGeometricSides(cellOf(grid, connector.cellId));
	const ring = connector.sides
		.toSorted((a, b) => a - b)
		.flatMap((side) => span(sides[side].from, sides[side].to, defaults.gangwayWidthRatio));
	const base = readStoreyElevation(grid.space, connector.storey);
	return prism(
		`gangway/${JSON.stringify(connector)}`,
		'gangway',
		ring,
		base,
		base + defaults.moduleDeckThicknessM
	);
}

function connectorPart(grid: ModuleGrid, connector: Connector): Part {
	if (connector.kind === 'collar') return collarPart(grid, connector);
	if (connector.kind === 'stack-collar') return stackCollarPart(grid, connector);
	if (connector.kind === 'slab') return deckPart(grid, connector);
	return gangwayPart(grid, connector);
}

type Scene = Readonly<{
	parcel: Parcel;
	modules: readonly (Bay & { supported: boolean })[];
	growth: readonly Bay[];
	connectors: readonly Connector[];
}>;

/** Plinth, modules, growth bays and connectors as one placeable object with named slots. */
export function createModuleObject(grid: ModuleGrid, scene: Scene) {
	const ring = scene.parcel.corners.map(({ position }) => position);
	const baseZ = readStoreyElevation(grid.space, 0);
	const parts = [
		prism('plinth', 'plinth', ring, baseZ - defaults.plinthDepthM, baseZ),
		...scene.modules.map((bay) => modulePart(grid, bay, bay.supported ? 'module' : 'unsupported')),
		...scene.growth.map((bay) => modulePart(grid, bay, 'ghost')),
		...scene.connectors.map((connector) => connectorPart(grid, connector))
	];
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	return PlaceableObject.create({
		id: 'module-study',
		slots: moduleSlots,
		parts,
		footprint: {
			width: Math.max(...xs) - Math.min(...xs),
			depth: Math.max(...ys) - Math.min(...ys)
		},
		anchors: []
	});
}
