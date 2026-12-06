import { defaults } from '../../../config/stage';
import {
	BufferGeometry,
	Float32BufferAttribute,
	Mesh,
	MeshBasicNodeMaterial,
	type Line2NodeMaterial
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { float, materialColor } from 'three/tsl';
import { convexHull, type Bounds3, type Vec2 } from '../../core/geometry';
import { graphite, grain, shadowReach, sun } from './tone';

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;

/** Shifts every point along the cast direction by its height, in metres on the ground plane. */
function castOffset(z: number): Vec2 {
	const length = z * shadowReach;
	return [-sun[0] * length, -sun[1] * length];
}

function strictlyInside(ring: readonly Vec2[], x: number, y: number) {
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % ring.length];
		if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0) return false;
	}
	return ring.length >= 3;
}

function recordExtremes(x: number, y: number, axes: number[], scores: number[], extremes: Vec2[]) {
	axes[0] = x;
	axes[1] = y;
	axes[2] = x + y;
	axes[3] = x - y;
	for (let a = 0; a < axes.length; a++) {
		const score = axes[a];
		if (score < scores[2 * a]) {
			scores[2 * a] = score;
			extremes[2 * a] = [x, y];
		}
		if (score > scores[2 * a + 1]) {
			scores[2 * a + 1] = score;
			extremes[2 * a + 1] = [x, y];
		}
	}
}

function shadowExtremes() {
	return {
		extremes: [] as Vec2[],
		axes: /* Exact arithmetic: x, y and the two diagonals. */ [0, 0, 0, 0],
		scores: [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]
	};
}

/** The convex outline of packed XYZ positions cast along the sun onto the plane z = 0. A ground
 * plane at height g shifts the outline by castOffset(−g). Points strictly inside the hull of the
 * eight extreme points cannot be on the outline and are skipped before sorting (Akl–Toussaint),
 * so large frames stay cheap. */
export function castHull(positions: ArrayLike<number>): readonly Vec2[] {
	const count = Math.floor(positions.length / xyz);
	if (!count) return [];
	const [kx, ky] = castOffset(/* Exact arithmetic: one metre of height. */ 1);
	const { extremes, axes, scores } = shadowExtremes();
	for (let i = 0; i < count; i++) {
		const z = positions[i * xyz + 2];
		const x = positions[i * xyz] + kx * z;
		const y = positions[i * xyz + 1] + ky * z;
		recordExtremes(x, y, axes, scores, extremes);
	}
	const core = convexHull(extremes);
	const boundary: Vec2[] = [];
	for (let i = 0; i < count; i++) {
		const z = positions[i * xyz + 2];
		const x = positions[i * xyz] + kx * z;
		const y = positions[i * xyz + 1] + ky * z;
		if (!strictlyInside(core, x, y)) boundary.push([x, y]);
	}
	return convexHull(boundary);
}

function unionHull(hulls: readonly (readonly Vec2[])[]) {
	let count = 0;
	const { extremes, axes, scores } = shadowExtremes();
	for (const hull of hulls) {
		for (const point of hull) {
			count++;
			const [x, y] = point;
			recordExtremes(x, y, axes, scores, extremes);
		}
	}
	if (count < /* Exact arithmetic: a 2D hull needs at least three points. */ 3)
		return { count, outline: [] as readonly Vec2[] };
	const core = convexHull(extremes);
	const boundary: Vec2[] = [];
	for (const hull of hulls) {
		for (const point of hull) {
			if (!strictlyInside(core, point[0], point[1])) boundary.push(point);
		}
	}
	return { count, outline: convexHull(boundary) };
}

/** The ground shadow: the joint hull of the cast outlines, shifted onto the ground under the
 * bounds. With no outlines it falls back to the swept bounding box. */
export function shadowPolygon({ min, max }: Bounds3, hulls: readonly (readonly Vec2[])[] = []) {
	const [left, bottom, ground] = min;
	const [right, top, height] = max;
	const z = ground - defaults.stageShadowOffsetM;
	const { count, outline } = unionHull(hulls);
	if (count >= /* Exact arithmetic: a shadow hull requires at least three input points. */ 3) {
		const [sx, sy] = castOffset(-ground);
		return outline.map(([x, y]) => [x + sx, y + sy, z]);
	}
	const [dx, dy] = castOffset(height - ground);
	return [
		[left, bottom, z],
		[right, bottom, z],
		[right + dx, bottom + dy, z],
		[right + dx, top + dy, z],
		[left + dx, top + dy, z],
		[left, top, z]
	];
}

/** Triangle fan over a convex ring: every triangle starts at the first corner. */
function fanIndices(count: number) {
	const indices: number[] = [];
	for (let i = /* Exact arithmetic: the second corner. */ 1; i + 1 < count; i++)
		indices.push(/* Exact arithmetic: the first corner. */ 0, i, i + 1);
	return indices;
}

export function projectGround(
	bounds: Bounds3,
	footprint: Bounds3,
	pencil: Line2NodeMaterial,
	hulls: readonly (readonly Vec2[])[] = []
) {
	const material = new MeshBasicNodeMaterial({ depthWrite: false });
	material.colorNode = graphite(
		materialColor,
		float(/* Exact arithmetic: zero leaves lightness unchanged. */ 0),
		float(grain.shadow)
	);
	const geometry = new BufferGeometry();
	let lastShadow: number[] | undefined;
	const setShadow = (bounds: Bounds3, hulls: readonly (readonly Vec2[])[]) => {
		const polygon = shadowPolygon(bounds, hulls);
		const flat = polygon.flat();
		if (
			lastShadow &&
			lastShadow.length === flat.length &&
			lastShadow.every((value, i) => value === flat[i])
		)
			return;
		lastShadow = flat;
		const position = geometry.getAttribute('position');
		if (position instanceof Float32BufferAttribute && position.count === polygon.length) {
			position.array.set(flat);
			position.needsUpdate = true;
		} else {
			if (position) geometry.dispose();
			geometry.setAttribute('position', new Float32BufferAttribute(flat, xyz));
			geometry.setIndex(fanIndices(polygon.length));
		}
		geometry.computeBoundingSphere();
	};
	setShadow(bounds, hulls);
	const shadow = new Mesh(geometry, material);
	shadow.renderOrder = defaults.stageShadowOrder;

	let lastOutline = outlinePositions(footprint);
	const outlineGeometry = new LineSegmentsGeometry().setPositions(lastOutline);
	const outline = new LineSegments2(outlineGeometry, pencil);
	const outlinePosition = outlineGeometry.getAttribute('instanceStart');
	if (!('data' in outlinePosition)) throw new Error('Expected interleaved ground outline');
	return {
		shadow,
		outline,
		update(bounds: Bounds3, footprint: Bounds3, hulls: readonly (readonly Vec2[])[] = []) {
			setShadow(bounds, hulls);
			const nextOutline = outlinePositions(footprint);
			if (
				lastOutline.length === nextOutline.length &&
				lastOutline.every((value, i) => value === nextOutline[i])
			)
				return;
			lastOutline = nextOutline;
			outlinePosition.data.array.set(nextOutline);
			outlinePosition.data.needsUpdate = true;
			outlineGeometry.computeBoundingBox();
			outlineGeometry.computeBoundingSphere();
		}
	};
}

function outlinePositions(footprint: Bounds3) {
	const { min, max } = footprint;
	const pad = Math.min(max[0] - min[0], max[1] - min[1]) * defaults.stageGroundOutlinePad;
	const z = min[2] - defaults.stageGroundOutlineOffsetM;
	const corners = [
		[min[0] - pad, min[1] - pad, z],
		[max[0] + pad, min[1] - pad, z],
		[max[0] + pad, max[1] + pad, z],
		[min[0] - pad, max[1] + pad, z]
	];
	return corners.flatMap((corner, i) => [...corner, ...corners[(i + 1) % corners.length]]);
}
