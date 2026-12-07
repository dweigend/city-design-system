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
import { measurePolygon, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import { readConvexOutline } from '../surface';
import { createGroundTone, shadowReach, sun } from './tone';

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;

/** Shifts every point along the cast direction by its height, in metres on the ground plane. */
function castOffset(z: number): Vec2 {
	const length = z * shadowReach;
	return [-sun[0] * length, -sun[1] * length];
}

/**
 * The convex outline of packed XYZ positions cast along the sun onto the plane z = 0.
 * A ground plane at height g shifts the outline by castOffset(−g).
 */
export function castHull(positions: ArrayLike<number>): readonly Vec2[] {
	const count = Math.floor(positions.length / xyz);
	if (!count) return [];
	const [kx, ky] = castOffset(/* Exact arithmetic: one metre of height. */ 1);
	return readConvexOutline((visit) => {
		for (let i = 0; i < count; i++) {
			const z = positions[i * xyz + 2];
			visit(positions[i * xyz] + kx * z, positions[i * xyz + 1] + ky * z);
		}
	}).outline;
}

function unionHull(hulls: readonly (readonly Vec2[])[]) {
	return readConvexOutline((visit) => {
		for (const hull of hulls) for (const [x, y] of hull) visit(x, y);
	});
}

/** The ground shadow: the joint hull of the cast outlines, shifted onto the ground under the
 * bounds. With no outlines it falls back to the swept bounding box. */
export function shadowPolygon(
	{ min, max }: Bounds3,
	hulls: readonly (readonly Vec2[])[] = []
): Vec3[] {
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

/** Fills the inset core and joins each of its sides to the corresponding hull edge. */
function shadowIndices(count: number) {
	const indices: number[] = [];
	for (let i = /* Exact arithmetic: the second corner. */ 1; i + 1 < count; i++)
		indices.push(count, count + i, count + i + 1);
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count;
		indices.push(i, next, count + next, i, count + next, count + i);
	}
	return indices;
}

function shadowVertices(bounds: Bounds3, hulls: readonly (readonly Vec2[])[]) {
	const polygon = shadowPolygon(bounds, hulls);
	const outer = polygon.flat();
	const rimCount = polygon.length;
	// A plane has a ground outline but no cast beyond it.
	if (bounds.min[2] === bounds.max[2]) return { positions: outer, rimCount };
	const { area, centroid } = measurePolygon(polygon);
	if (!area || !centroid) return { positions: outer, rimCount };
	const [centerX, centerY] = centroid;
	const share = defaults.stageGroundShadowFeatherShare;
	const inset = polygon.map(([x, y, z]) => [
		x + (centerX - x) * share,
		y + (centerY - y) * share,
		z
	]);
	return { positions: outer.concat(inset.flat()), rimCount };
}

function shadowGeometry({ positions, rimCount }: ReturnType<typeof shadowVertices>) {
	const edge = new Float32Array(positions.length / xyz);
	edge.fill(/* Exact arithmetic: unit feather weight on the inset ring. */ 1, rimCount);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, xyz));
	geometry.setAttribute(
		'shadowEdge',
		new Float32BufferAttribute(edge, /* Exact arithmetic: one weight per vertex. */ 1)
	);
	geometry.setIndex(edge.length > rimCount ? shadowIndices(rimCount) : []);
	geometry.computeBoundingSphere();
	return geometry;
}

export function projectGround(
	bounds: Bounds3,
	footprint: Bounds3,
	pencil: Line2NodeMaterial,
	hulls: readonly (readonly Vec2[])[] = []
) {
	const material = new MeshBasicNodeMaterial({ depthWrite: false, transparent: true });
	const tone = createGroundTone(bounds, footprint);
	material.colorNode = tone.color;
	material.opacityNode = tone.opacity;
	let lastShadow = shadowVertices(bounds, hulls);
	const shadow = new Mesh(shadowGeometry(lastShadow), material);
	shadow.renderOrder = defaults.stageShadowOrder;
	const setShadow = (bounds: Bounds3, hulls: readonly (readonly Vec2[])[]) => {
		const next = shadowVertices(bounds, hulls);
		const sameSize =
			lastShadow.rimCount === next.rimCount &&
			lastShadow.positions.length === next.positions.length;
		if (sameSize && lastShadow.positions.every((value, i) => value === next.positions[i])) return;
		const geometry = shadow.geometry;
		lastShadow = next;
		if (!sameSize) {
			shadow.geometry = shadowGeometry(next);
			geometry.dispose();
			return;
		}
		const position = geometry.getAttribute('position');
		position.array.set(next.positions);
		position.needsUpdate = true;
		geometry.computeBoundingSphere();
	};

	let lastOutline = outlinePositions(footprint);
	const outlineGeometry = new LineSegmentsGeometry().setPositions(lastOutline);
	const outline = new LineSegments2(outlineGeometry, pencil);
	const outlinePosition = outlineGeometry.getAttribute('instanceStart');
	if (!('data' in outlinePosition)) throw new Error('Expected interleaved ground outline');
	return {
		shadow,
		outline,
		coverage: tone.coverage,
		get groundZ() {
			return tone.groundZ;
		},
		update(bounds: Bounds3, footprint: Bounds3, hulls: readonly (readonly Vec2[])[] = []) {
			tone.fit(bounds, footprint);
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
