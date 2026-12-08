import earcut from 'earcut';
import {
	convexHull,
	distance,
	isConvexCounterclockwise,
	measurePolygon,
	sum,
	type Vec2
} from '../../core/geometry';
import { readFrontageSegments, readStoreyElevation, type CellSpace } from '../../domain/cell-space';
import { memberSections } from '../../domain/structure';
import type { HouseSite, HouseDocument, Part, Role } from './contract';
import { planHouseOccupancy } from './parcel-occupancy';
import { readParcelAccess } from './parcel-access';
import { localCoordinates, readParcelLayoutSpace } from './parcel-layout';
import { readRotation } from './body-transform';

type Prism = Extract<Part, { id: `prism-${number}` }>;

type PolygonSite = Extract<HouseSite, { kind: 'polygon' }>;

/** Captures a detached polygon frame and subdivision in site-local XY meters and world Z meters.
 * Optional column heights count occupied storeys above each column's planned start. */
export function createParcelHouseSite(
	ring: readonly Vec2[],
	space: CellSpace,
	fillProfile: boolean,
	columnHeights?: Readonly<Record<string, number>>
): PolygonSite {
	const [[a, b] = [ring[0], ring[1]]] = readFrontageSegments(space);
	const rotate = Math.atan2(b[1] - a[1], b[0] - a[0]);
	const at = measurePolygon(ring).centroid ?? a;
	const { id, kind, cells, houseRules, datumIndex, storeyHeightsM, storeyElevationsM } = space;
	const toLocal = localCoordinates(at, rotate);
	return {
		kind: 'polygon',
		at,
		rotate,
		footprint: ring.map(toLocal),
		parcelLayout: structuredClone({
			id,
			kind,
			coordinates: 'site',
			cells: cells.map((cell) => ({ ...cell, quad: cell.quad.map(toLocal) })),
			houseRules,
			datumIndex,
			storeyHeightsM,
			storeyElevationsM,
			fillProfile,
			columnHeights
		})
	};
}

function convexPieces(ring: readonly Vec2[]) {
	const hull = convexHull(ring);
	if (
		isConvexCounterclockwise(ring) ||
		Math.abs(measurePolygon(hull).area - measurePolygon(ring).area) <= Number.EPSILON
	)
		return [hull];
	const triangles = earcut(ring.flat());
	const pieces: (readonly Vec2[])[] = [];
	for (let i = 0; i < triangles.length; i += 3)
		pieces.push(convexHull(triangles.slice(i, i + 3).map((vertex) => ring[vertex])));
	return pieces;
}

function towards([x, y]: Vec2, [u, v]: Vec2, ratio: number): Vec2 {
	return [x + (u - x) * ratio, y + (v - y) * ratio];
}

// FORM-13: edge piers give raised prisms real roof seats and leave the middle open.
function cornerPiers(outline: readonly Vec2[]): readonly (readonly Vec2[])[] {
	const widthM = memberSections.heavy.widthM;
	return [0, Math.floor(outline.length / 2)].map((index) => {
		const corner = outline[index];
		const next = outline[(index + 1) % outline.length];
		const previous = outline[(index + outline.length - 1) % outline.length];
		return [
			corner,
			towards(corner, next, Math.min(1 / 2, widthM / distance(corner, next))),
			towards(corner, previous, Math.min(1 / 2, widthM / distance(corner, previous)))
		];
	});
}

export function planParcelCourtyard(
	document: HouseDocument,
	{ at = [0, 0], rotate = 0, parcelLayout }: PolygonSite
) {
	if (!parcelLayout) throw new RangeError('Expected a parcel layout');
	const { fillProfile, columnHeights } = parcelLayout;
	const space = readParcelLayoutSpace(parcelLayout);
	const turn = readRotation({ yaw: rotate });
	const { paths, court, runs } = readFrontageSegments(space).length
		? planHouseOccupancy(space, document, fillProfile)
		: {
				paths: [],
				court: new Set<string>(),
				runs: space.cells.map(() => ({ fromStorey: 0, toStorey: 0 }))
			};
	let count = 0;
	const plans = space.cells.map((cell, index) => {
		const { fromStorey, toStorey } = runs[index];
		const role: Role = toStorey <= fromStorey ? 'annex' : fromStorey === 0 ? 'wing' : 'base';
		const outlines = convexPieces(cell.quad);
		const prisms = outlines.map((outlineM): Prism => ({
			kind: 'mass',
			id: `prism-${++count}`,
			options: { type: 'prism', role, outlineM }
		}));
		return { id: cell.id, fromStorey, toStorey, outlines, prisms };
	});
	const parts: Prism[] = [];
	const bearingParts: Prism[] = [];
	for (const { id, fromStorey, toStorey, outlines, prisms } of plans) {
		const bottomZ = readStoreyElevation(space, fromStorey);
		const elevationM = bottomZ - space.baseZ;
		const supports =
			fromStorey > 0
				? outlines.flatMap(cornerPiers).map((outlineM): Prism => ({
						kind: 'mass',
						id: `prism-${++count}`,
						options: { type: 'prism', role: 'base', outlineM, heightM: elevationM }
					}))
				: [];
		const stories = Math.min(
			columnHeights?.[id] ?? toStorey - fromStorey,
			space.storeyCount - fromStorey
		);
		if (stories <= 0) continue;
		const heightM = readStoreyElevation(space, fromStorey + stories) - bottomZ;
		for (const part of prisms)
			parts.push({ ...part, options: { ...part.options, stories, heightM, elevationM } });
		bearingParts.push(...supports);
	}
	const columns = plans.map(({ id, fromStorey, prisms }) => ({
		id,
		fromStorey,
		bodies: prisms.map(({ id }) => id)
	}));
	return {
		parts: [...parts, ...bearingParts],
		columns,
		readAccess: (built: ReadonlySet<string>) => {
			const occupied = new Set(
				columns.filter(({ bodies }) => bodies.some((id) => built.has(id))).map(({ id }) => id)
			);
			const access = readParcelAccess(space, plans, paths, court, occupied);
			return {
				...access,
				anchors: access.anchors.map((anchor) => ({
					...anchor,
					position: sum([...at, 0], turn(anchor.position)),
					normal: turn(anchor.normal)
				}))
			};
		}
	};
}

/** Traces a single cell-space boundary in world meters, starting at its first outside side. */
export function readCellSpaceRing({ cells }: CellSpace): Vec2[] {
	const edges = new Map<string, { to: string; point: Vec2 }>();
	for (const { cornerIds, quad, sides } of cells)
		for (const [i, side] of sides.entries()) {
			if (side.neighbour !== null) continue;
			edges.set(cornerIds[i], { to: cornerIds[(i + 1) % cornerIds.length], point: quad[i] });
		}
	const start = edges.keys().next().value;
	const ring: Vec2[] = [];
	let next = start;
	do {
		const edge = next === undefined ? undefined : edges.get(next);
		if (!edge || ring.length >= edges.size)
			throw new RangeError('Unclosed house cell-space outline');
		ring.push(edge.point);
		next = edge.to;
	} while (next !== start);
	if (ring.length !== edges.size)
		throw new RangeError('Expected a single house cell-space outline');
	return ring;
}
