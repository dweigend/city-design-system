import { defaults } from '../../../config/valley-projection';
import { measurePolygon, type Vec3 } from '../../core/geometry';
import { channelPolygons, type Valley } from '../../domain/valley';
import type { ReachFrame } from './frame';
import { waterUnion, type WaterFace } from './water-union';

type Polygon = readonly Vec3[];

export type Mesh = { kind: 'mesh'; positions: number[]; indices: number[] };

export function mesh(): Mesh {
	return { kind: 'mesh', positions: [], indices: [] };
}

function clip(polygon: Polygon, axis: 0 | 1, bound: number, side: number): Polygon {
	const result: Vec3[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % polygon.length];
		const inside = side * (a[axis] - bound) <= 0;
		if (inside) result.push(a);
		if (inside === side * (b[axis] - bound) <= 0) continue;
		const t = (bound - a[axis]) / (b[axis] - a[axis]);
		result.push([
			axis === 0 ? bound : a[0] + (b[0] - a[0]) * t,
			axis === 1 ? bound : a[1] + (b[1] - a[1]) * t,
			a[2] + (b[2] - a[2]) * t
		]);
	}
	return result;
}

function clipWindow(polygon: Polygon, x: number, y: number): Polygon {
	// Each bit denotes one outside half-plane. A common bit rejects the entire polygon.
	let allOutside = /* Exact arithmetic: four half-plane bits set. */ 0b1111;
	let anyOutside = 0;
	for (const point of polygon) {
		const outside =
			Number(point[0] < -x) |
			(Number(point[0] > x) << 1) |
			(Number(point[1] < -y) << /* Exact arithmetic: below-window outcode bit. */ 2) |
			(Number(point[1] > y) << /* Exact arithmetic: above-window outcode bit. */ 3);
		allOutside &= outside;
		anyOutside |= outside;
	}
	if (!anyOutside) return polygon;
	if (allOutside) return [];
	const along = /* Exact arithmetic: X coordinate index. */ 0;
	const across = /* Exact arithmetic: Y coordinate index. */ 1;
	const low = /* Exact arithmetic: outward sign at the low bound. */ -1;
	const high = /* Exact arithmetic: outward sign at the high bound. */ 1;
	return clip(
		clip(clip(clip(polygon, along, -x, low), along, x, high), across, -y, low),
		across,
		y,
		high
	);
}

const weldHashFactors =
	/* Exact arithmetic: multiplicative hash factors for XYZ lattice coordinates. */ [
		73856093, 19349663, 83492791
	] as const;

type Weld = { byPosition: Map<number, number>; rounded: number[]; next: number[] };

function weld(surface: Mesh, { byPosition, rounded, next }: Weld) {
	return (point: Vec3) => {
		const unit = defaults.valleyWaterWeldPerM;
		const x = point[0];
		const y = point[1];
		const z = point[2];
		const qx = Math.round(x * unit);
		const qy = Math.round(y * unit);
		const qz = Math.round(z * unit);
		// Hash the rounded coordinates, then compare the full coordinates on collisions.
		const key =
			Math.imul(qx, weldHashFactors[0]) ^
			Math.imul(qy, weldHashFactors[1]) ^
			Math.imul(qz, weldHashFactors[2]);
		const head = byPosition.get(key) ?? -1;
		for (let index = head; index >= 0; index = next[index]) {
			const offset = index * /* Exact arithmetic: XYZ components per vertex. */ 3;
			if (rounded[offset] === qx && rounded[offset + 1] === qy && rounded[offset + 2] === qz)
				return index;
		}
		const index = next.length;
		rounded.push(qx, qy, qz);
		next.push(head);
		surface.positions.push(x, y, z);
		byPosition.set(key, index);
		return index;
	};
}

type WaterState = {
	surface: Mesh;
	weld: Weld;
	polygons: Polygon[];
	union: ReturnType<typeof waterUnion>;
	area: number;
};

function waterBuilder(frame: ReachFrame, width: number, scale: number, lakes?: WaterState) {
	const state: WaterState = {
		surface: lakes
			? {
					kind: 'mesh',
					positions: lakes.surface.positions.slice(),
					indices: lakes.surface.indices.slice()
				}
			: mesh(),
		weld: {
			byPosition: new Map(lakes?.weld.byPosition),
			rounded: lakes?.weld.rounded.slice() ?? [],
			next: lakes?.weld.next.slice() ?? []
		},
		polygons: lakes?.polygons.slice() ?? [],
		union: lakes?.union.fork() ?? waterUnion(),
		area: lakes?.area ?? 0
	};
	const { surface, polygons, union } = state;
	const point = weld(surface, state.weld);
	const append = ({ polygon, split }: WaterFace) => {
		const indices: number[] = [];
		for (const vertex of polygon) indices.push(point(vertex));
		// A fan from a boundary vertex can skip collinear seam edges. Use an interior fan
		// for pieces with split edges so every inserted vertex reaches the mesh.
		const a = split ? fanCenter(polygon) : polygon[0];
		const first = split ? point(a) : indices[0];
		for (let i = split ? 0 : 1; i < (split ? polygon.length : polygon.length - 1); i++) {
			const next = i + 1 === polygon.length ? 0 : i + 1;
			const b = polygon[i];
			const c = polygon[next];
			if (first === indices[i] || indices[i] === indices[next] || first === indices[next]) continue;
			const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
			if (Math.abs(area) < defaults.valleyWaterTriangleArea2ToleranceM2) continue;
			if (area > 0) surface.indices.push(first, indices[i], indices[next]);
			else surface.indices.push(first, indices[next], indices[i]);
		}
		polygons.push(polygon);
		state.area += measurePolygon(polygon).area;
	};
	const add = (world: Polygon) => {
		const local: Vec3[] = [];
		for (const vertex of world) {
			const point = frame.toLocal(vertex[0], vertex[1]);
			local.push([point[0], point[1], vertex[2] * scale]);
		}
		for (const part of union(clipWindow(local, frame.length / 2, width / 2))) append(part);
	};
	return { state, add };
}

function fanCenter(polygon: Polygon): Vec3 {
	const center: [number, number, number] = /* Exact arithmetic: fan sum starts at the origin. */ [
		0, 0, 0
	];
	const weight = 1 / polygon.length;
	for (const point of polygon) {
		center[0] += point[0] * weight;
		center[1] += point[1] * weight;
		center[2] += point[2] * weight;
	}
	return center;
}

function addLakes(lakes: Valley['lakes'], { add }: ReturnType<typeof waterBuilder>) {
	for (const { vertices, indices, level } of lakes) {
		const vertex = (i: number): Vec3 => {
			const point = vertices[indices[i]];
			return [point[0], point[1], level];
		};
		for (let i = 0; i < indices.length; i += 3) {
			add([
				vertex(i),
				vertex(i + 1),
				vertex(i + /* Exact arithmetic: the third vertex of the triangle. */ 2)
			]);
		}
	}
}

function addChannels(valley: Valley, { state, add }: ReturnType<typeof waterBuilder>) {
	const lakeArea = state.area;
	const trunk = valley.reaches.filter(({ trunk }) => trunk);
	const tributaries = valley.reaches.filter(({ trunk }) => !trunk);
	for (const polygon of channelPolygons(trunk)) add(polygon);
	for (const polygon of channelPolygons(tributaries)) add(polygon);
	return { surface: state.surface, polygons: state.polygons, area: state.area, lakeArea };
}

export function waterSurface(valley: Valley, frame: ReachFrame, width: number, scale: number) {
	const builder = waterBuilder(frame, width, scale);
	addLakes(valley.lakes, builder);
	return addChannels(valley, builder);
}

/** Reuses the lake prefix of the priority union for a fixed frame and height scale. */
export function createWaterProjector(): typeof waterSurface {
	let prepared:
		| {
				lakes: Valley['lakes'];
				toLocal: ReachFrame['toLocal'];
				width: number;
				scale: number;
				state: WaterState;
		  }
		| undefined;
	return (valley, frame, width, scale) => {
		const { lakes } = valley;
		if (!lakes.length) return waterSurface(valley, frame, width, scale);
		const { toLocal } = frame;
		if (
			prepared?.lakes !== lakes ||
			prepared.toLocal !== toLocal ||
			prepared.width !== width ||
			prepared.scale !== scale
		) {
			const builder = waterBuilder(frame, width, scale);
			addLakes(lakes, builder);
			prepared = { lakes, toLocal, width, scale, state: builder.state };
		}
		return addChannels(valley, waterBuilder(frame, width, scale, prepared.state));
	};
}

export type SectionPoint = { x: number; y: number; z: number; water: number; bankSide: -1 | 0 | 1 };

export function waterSections(sides: readonly (readonly SectionPoint[])[]): Mesh {
	const result = mesh();
	for (const side of sides) {
		for (let i = 1; i < side.length; i++) {
			const [a, b] = [side[i - 1], side[i]];
			if (a.water < a.z || b.water < b.z || (a.water === a.z && b.water === b.z)) continue;
			const start = result.positions.length / 3;
			result.positions.push(a.x, a.y, a.water, a.x, a.y, a.z, b.x, b.y, b.water, b.x, b.y, b.z);
			const far = start + /* Exact arithmetic: the fourth vertex completes the quad. */ 3;
			result.indices.push(
				start,
				start + 1,
				start + /* Exact arithmetic: second pair. */ 2,
				start + /* Exact arithmetic: second pair. */ 2,
				start + 1,
				far
			);
		}
	}
	return result;
}
