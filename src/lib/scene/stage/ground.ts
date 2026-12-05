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
		const [ax, ay] = ring[i];
		const [bx, by] = ring[(i + 1) % ring.length];
		if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0) return false;
	}
	return ring.length >= 3;
}

/** The convex outline of packed XYZ positions cast along the sun onto the plane z = 0. A ground
 * plane at height g shifts the outline by castOffset(−g). Points strictly inside the hull of the
 * eight extreme points cannot be on the outline and are skipped before sorting (Akl–Toussaint),
 * so large frames stay cheap. */
export function castHull(positions: ArrayLike<number>): readonly Vec2[] {
	const count = Math.floor(positions.length / xyz);
	if (!count) return [];
	const [kx, ky] = castOffset(/* Exact arithmetic: one metre of height. */ 1);
	const points: Vec2[] = [];
	const extremes: Vec2[] = [];
	const scores = [
		Infinity,
		-Infinity,
		Infinity,
		-Infinity,
		Infinity,
		-Infinity,
		Infinity,
		-Infinity
	];
	for (let i = 0; i < count; i++) {
		const z = positions[i * xyz + 2];
		const point: Vec2 = [positions[i * xyz] + kx * z, positions[i * xyz + 1] + ky * z];
		points.push(point);
		const [x, y] = point;
		const axes = [x, y, x + y, x - y];
		for (let a = 0; a < axes.length; a++) {
			if (axes[a] < scores[2 * a]) [scores[2 * a], extremes[2 * a]] = [axes[a], point];
			if (axes[a] > scores[2 * a + 1]) [scores[2 * a + 1], extremes[2 * a + 1]] = [axes[a], point];
		}
	}
	const core = convexHull(extremes);
	return convexHull(points.filter(([x, y]) => !strictlyInside(core, x, y)));
}

/** The ground shadow: the joint hull of the cast outlines, shifted onto the ground under the
 * bounds. With no outlines it falls back to the swept bounding box. */
export function shadowPolygon({ min, max }: Bounds3, hulls: readonly (readonly Vec2[])[] = []) {
	const [left, bottom, ground] = min;
	const [right, top, height] = max;
	const z = ground - defaults.stageShadowOffsetM;
	const points = hulls.flat();
	if (points.length >= 3) {
		const [sx, sy] = castOffset(-ground);
		return convexHull(points).map(([x, y]) => [x + sx, y + sy, z]);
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
	const setShadow = (bounds: Bounds3, hulls: readonly (readonly Vec2[])[]) => {
		const polygon = shadowPolygon(bounds, hulls);
		geometry.setAttribute('position', new Float32BufferAttribute(polygon.flat(), xyz));
		geometry.setIndex(fanIndices(polygon.length));
		geometry.computeBoundingSphere();
	};
	setShadow(bounds, hulls);
	const shadow = new Mesh(geometry, material);
	shadow.renderOrder = defaults.stageShadowOrder;

	const outlineGeometry = new LineSegmentsGeometry().setPositions(outlinePositions(footprint));
	const outline = new LineSegments2(outlineGeometry, pencil);
	const outlinePosition = outlineGeometry.getAttribute('instanceStart');
	if (!('data' in outlinePosition)) throw new Error('Expected interleaved ground outline');
	return {
		shadow,
		outline,
		update(bounds: Bounds3, footprint: Bounds3, hulls: readonly (readonly Vec2[])[] = []) {
			setShadow(bounds, hulls);
			outlinePosition.data.array.set(outlinePositions(footprint));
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
