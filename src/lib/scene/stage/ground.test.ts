import { expect, test } from 'bun:test';
import { Line2NodeMaterial } from 'three/webgpu';
import type { Bounds3, Vec2 } from '../../core/geometry';
import { projectGround, shadowPolygon } from './ground';

test('cast shading follows the ground elevation and retains buffers on unchanged updates', () => {
	const bounds: Bounds3 = { min: [-2, -2, 4], max: [2, 2, 9] };
	const footprint: Bounds3 = { min: [-1, -1, 4], max: [1, 1, 5] };
	const pencil = new Line2NodeMaterial();
	const ground = projectGround(bounds, footprint, pencil);
	const positions = ground.shadow.geometry.getAttribute('position');
	const edge = ground.shadow.geometry.getAttribute('shadowEdge');
	const indices = ground.shadow.geometry.index;
	try {
		expect(ground.groundZ).toBe(4);
		expect(ground.shadow.material.depthWrite).toBe(false);
		expect(ground.shadow.material.opacityNode).toBeTruthy();
		ground.update(bounds, footprint);
		expect(ground.shadow.geometry.getAttribute('position')).toBe(positions);
		expect(ground.shadow.geometry.getAttribute('shadowEdge')).toBe(edge);
		expect(ground.shadow.geometry.index).toBe(indices);
		ground.update({ min: [-2, -2, 6], max: [2, 2, 11] }, { min: [-1, -1, 6], max: [1, 1, 7] });
		expect(ground.groundZ).toBe(6);
		expect(ground.shadow.geometry.getAttribute('position')).toBe(positions);
		expect(ground.shadow.geometry.getAttribute('shadowEdge')).toBe(edge);
		expect(ground.shadow.geometry.index).toBe(indices);
	} finally {
		ground.shadow.geometry.dispose();
		ground.shadow.material.dispose();
		ground.outline.geometry.dispose();
		pencil.dispose();
	}
});

test('the cast shadow feathers to zero around the hull and releases buffers when it changes size', () => {
	const bounds: Bounds3 = { min: [-2, -2, 0], max: [2, 2, 5] };
	const triangle: Vec2[] = [
		[0, 0],
		[3, 0],
		[0, 3]
	];
	const quad: Vec2[] = [
		[0, 0],
		[3, 0],
		[4, 2],
		[0, 3]
	];
	const pencil = new Line2NodeMaterial();
	const ground = projectGround(bounds, bounds, pencil, [triangle]);
	const previous = ground.shadow.geometry;
	let disposals = 0;
	previous.addEventListener('dispose', () => disposals++);

	function checkFeather(hull: Vec2[], indexCount: number) {
		const { geometry } = ground.shadow;
		const position = geometry.getAttribute('position');
		const edge = geometry.getAttribute('shadowEdge');
		const outer = shadowPolygon(bounds, [hull]).flat();
		expect(Array.from(position.array.slice(0, outer.length))).toEqual(
			Array.from(new Float32Array(outer))
		);
		expect(edge.count).toBe(position.count);
		expect(Array.from(edge.array)).toEqual([...hull.map(() => 0), ...hull.map(() => 1)]);
		expect(geometry.index?.count).toBe(indexCount);
		expect(Math.max(...(geometry.index?.array ?? []))).toBe(position.count - 1);
	}

	try {
		checkFeather(triangle, 21);
		ground.update(bounds, bounds, [quad]);
		expect(disposals).toBe(1);
		expect(ground.shadow.geometry).not.toBe(previous);
		checkFeather(quad, 30);
		ground.update(bounds, bounds, [quad]);
		expect(disposals).toBe(1);
	} finally {
		ground.shadow.geometry.dispose();
		ground.shadow.material.dispose();
		ground.outline.geometry.dispose();
		pencil.dispose();
	}
});
