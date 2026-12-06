import { timeLimit, visibleAt } from './time';
import { uniform } from 'three/tsl';
import { expect, test } from 'bun:test';
import {
	Box3,
	BufferGeometry,
	DataTexture,
	Color,
	Float32BufferAttribute,
	Group,
	Mesh,
	MeshBasicMaterial,
	Object3D,
	OrthographicCamera,
	Vector3
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { defaults } from '../../../config/stage';
import { dotProduct, displacement, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { Random } from '../../core/random';
import { createCellSpace, parcelEdgeId } from '../../domain/cell-space';
import { createHouseCourt } from '../../domain/house-court';
import {
	createMassing,
	createMassingParts,
	createSetbackMassing,
	createPorousMassing
} from '../../domain/massing';
import type { Drawable } from '../surface';
import {
	Stage,
	createStageSlot,
	projectFocus,
	stageExample,
	stageNavigation,
	type Display,
	type View,
	type ViewFit
} from './index';
import {
	anchoredPan,
	cameraFrame,
	fitCamera,
	groundAt,
	pickGround,
	readRay,
	readView,
	type CameraFrame
} from './camera';
import {
	createContent,
	detachChildren,
	displayTerrainAnchor,
	hasSameGeometry,
	rayHit
} from './content';
import { readPartTransform, verticalTransform } from './dissection';
import { strokeMaterials } from './edges';
import { chunkKey, sortTranslucent } from './batch';
import { projectPart, segmentData } from './part';
import { createRows } from './rows';
import { drawingPalette } from './tone';
import { readPartWarp } from './warp';
import { projectTerrainField } from './field';

function contentOf() {
	return { content: createContent(strokeMaterials(true), drawingPalette(), true) };
}
import { edgeGeometry } from './edges';
import { shapeArrays } from '../surface';
import { individualMaterials } from './individual-materials';
import { castHull, shadowPolygon } from './ground';
import { readDisplay } from './material';
import { stageState } from './state';
import { withHeadlessStage } from './stage.test-fixture';
import { touchNavigation } from './touch-navigation';

test('has no camera ray before a frame is displayed', () => {
	expect(readRay(undefined, [15, -20])).toBeUndefined();
});

test('stage rays and ground picks follow the last rendered fit and year', async () => {
	await withHeadlessStage(
		async ({ stage, draw, readPending }) => {
			stage.setView('plan');
			stage.show([
				{
					id: 'ground',
					color: '--paper',
					finish: 'terrain',
					time: { born: 0, died: 1 },
					shape: {
						kind: 'mesh',
						positions: [-20, -20, 2, 20, -20, 2, 0, 20, 2],
						indices: [0, 1, 2]
					}
				},
				{
					id: 'raised-ground',
					color: '--paper',
					finish: 'terrain',
					time: { born: 1 },
					shape: {
						kind: 'mesh',
						positions: [-20, -20, 5, 20, -20, 5, 0, 20, 5],
						indices: [0, 1, 2]
					}
				}
			]);
			// Before the first frame renders, Stage.readRay() has no displayedFrame.
			expect(stage.readRay([40, -20])).toBeUndefined();
			draw();
			const firstRay = required(stage.readRay([40, -20]), 'first rendered ray');

			// Queueing a new fit must not alter Stage.readRay() before the next frame renders.
			stage.setFit({ zoom: 2, offset: [0, 0] });
			expect(stage.readRay([40, -20])).toEqual(firstRay);

			draw();
			const zoomedRay = required(stage.readRay([40, -20]), 'zoomed rendered ray');
			expect(zoomedRay.direction).toEqual(firstRay.direction);
			expect(zoomedRay.origin).not.toEqual(firstRay.origin);

			expect(required(stage.pickGround([0, 0]), 'initial ground hit')[2]).toBeCloseTo(2);
			stage.setYear(1);
			expect(required(stage.pickGround([0, 0]), 'queued year ground hit')[2]).toBeCloseTo(2);
			draw();
			expect(required(stage.pickGround([0, 0]), 'rendered year ground hit')[2]).toBeCloseTo(5);

			// Clearing content must not drop picks against the last rendered terrain until the next frame renders.
			stage.show([]);
			expect(required(stage.pickGround([0, 0]), 'pre-clear ground hit')[2]).toBeCloseTo(5);
			draw();
			expect(stage.pickGround([0, 0])).toBeUndefined();

			// Replacing a double-sided landscape terrain in place must keep picking the last rendered height until render.
			const field = {
				columns: 2,
				rows: 2,
				origin: [-20, -20] as [number, number],
				width: 40,
				depth: 40,
				samples: new Float32Array(16)
			};
			const plainTerrainAt = (z: number): Drawable => ({
				id: 'live-ground',
				color: '--paper',
				finish: 'terrain',
				terrainField: field,
				shape: {
					kind: 'mesh',
					// Reversed winding exercises DoubleSide picking on the detached copy.
					positions: [-20, -20, z, 20, -20, z, 20, 20, z, -20, 20, z],
					indices: [0, 2, 1, 0, 3, 2]
				}
			});
			stage.show([plainTerrainAt(3)]);
			draw();
			expect(required(stage.pickGround([0, 0]), 'initial live-ground hit')[2]).toBeCloseTo(3);
			stage.show([plainTerrainAt(8)]);
			expect(required(stage.pickGround([0, 0]), 'pre-replace ground hit')[2]).toBeCloseTo(3);
			draw();
			expect(required(stage.pickGround([0, 0]), 'post-replace ground hit')[2]).toBeCloseTo(8);

			// Changing warp.amount alone on identical shape/warp references must keep picking the last rendered position.
			const warpedShape = {
				kind: 'mesh' as const,
				positions: [-20, -20, 8, 20, -20, 8, 20, 20, 8, -20, 20, 8],
				indices: [0, 2, 1, 0, 3, 2]
			};
			const warpFill = [50, 0, 50, 0, 50, 0, 50, 0];
			const warpedTerrain = (amount: number): Drawable => ({
				id: 'warped-ground',
				color: '--paper',
				finish: 'terrain',
				terrainField: field,
				warp: { fill: warpFill, amount },
				shape: warpedShape
			});
			stage.show([warpedTerrain(0)]);
			draw();
			const buildsBeforeWarp = stage.read().geometryBuildCount;
			expect(required(stage.pickGround([0, 0]), 'unwarped hit')[0]).toBeCloseTo(0);
			stage.show([warpedTerrain(1)]);
			expect(stage.read().geometryBuildCount).toBe(buildsBeforeWarp);
			expect(required(stage.pickGround([0, 0]), 'pre-warp hit')[0]).toBeCloseTo(0);
			draw();
			expect(required(stage.pickGround([0, 0]), 'warped hit')[0]).toBeCloseTo(50);
			stage.show([warpedTerrain(0)]);
			expect(stage.read().geometryBuildCount).toBe(buildsBeforeWarp);
			expect(required(stage.pickGround([0, 0]), 'pre-unwarp hit')[0]).toBeCloseTo(50);
			draw();
			expect(required(stage.pickGround([0, 0]), 'restored unwarped hit')[0]).toBeCloseTo(0);
			stage.setFit({ zoom: 3 });
			expect(readPending()).toBe(1);
			await stage.delete();
			expect(readPending()).toBe(0);
			expect(stage.pickGround([0, 0])).toBeUndefined();
			expect(stage.readRay([0, 0])).toBeUndefined();
		},
		{ size: [400, 200], fit: { zoom: 1, offset: [0, 0] } }
	);
});

function deferred() {
	let settle: { resolve: () => void; reject: (reason: Error) => void } | undefined;
	const promise = new Promise<void>((resolve, reject) => (settle = { resolve, reject }));
	if (!settle) throw new Error('Promise executor did not run');
	return { promise, ...settle };
}

/** Lets every already settled promise run its reactions. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

function watch(ready: Promise<void>) {
	const seen = { open: false };
	void ready.then(() => (seen.open = true));
	return seen;
}

test('serializes stage slots through asynchronous deletion and early surrender', async () => {
	const slot = createStageSlot();
	const [first, second, third] = [slot.take(), slot.take(), slot.take()];
	const seen = [first, second, third].map(({ ready }) => watch(ready));
	const open = () => seen.map((turn) => turn.open);
	await settled();
	expect(open()).toEqual([true, false, false]);

	const deletion = deferred();
	first.close(deletion.promise);
	await settled();
	expect(open()).toEqual([true, false, false]);

	const order: number[] = [];
	void second.ready.then(() => order.push(2));
	void third.ready.then(() => order.push(3));
	second.close();
	await settled();
	expect(open()).toEqual([true, false, false]);

	deletion.resolve();
	await settled();
	expect(order).toEqual([2, 3]);
});

test('a deletion that fails frees the slot', async () => {
	const slot = createStageSlot();
	const deletion = deferred();
	slot.take().close(deletion.promise);
	const next = watch(slot.take().ready);
	deletion.reject(new Error('Device lost'));
	await settled();
	expect(next.open).toBe(true);
});

test.each(['iso', 'plan'] as const)('casts the %s ray through the ground hit', (view) => {
	const { content } = contentOf();
	content.show([
		{
			id: 'ground',
			color: '--paper',
			finish: 'terrain',
			shape: { kind: 'mesh', positions: [-20, -20, 2, 20, -20, 2, 0, 20, 2], indices: [0, 1, 2] }
		}
	]);
	content.update(appearance, true);
	try {
		const camera = fitCamera(view, { min: [-20, -20, 2], max: [20, 20, 8] }, 2, true, {
			bearing: 0.6,
			width: 40,
			zoom: 2,
			offset: [1, -2]
		});
		const frame = { ...cameraFrame(camera, 400), hit: content.hit };
		const offset = [15, -20] as const;
		const ray = required(readRay(frame, offset), 'rendered camera ray');
		const ground = required(pickGround(frame, offset), 'displayed ground hit');
		const { halfWidth, halfHeight, near, far, eye, center, up } = camera;
		const reference = new OrthographicCamera(
			-halfWidth,
			halfWidth,
			halfHeight,
			-halfHeight,
			near,
			far
		);
		reference.position.set(...eye);
		reference.up.set(...up);
		reference.lookAt(...center);
		reference.updateMatrixWorld();
		const worldNear = new Vector3(offset[0] / 200, -offset[1] / 100, -1).unproject(reference);
		for (const [axis, coordinate] of worldNear.toArray().entries())
			expect(ray.origin[axis] + near * ray.direction[axis]).toBeCloseTo(coordinate);
		expect(ground[2]).toBeCloseTo(2);
		expect(Math.hypot(...ray.direction)).toBeCloseTo(1);
		expect(ray.direction[2]).toBeLessThan(0);
		const relative = displacement(ray.origin, ground);
		const distance = dotProduct(relative, ray.direction);
		expect(distance).toBeGreaterThan(0);
		for (const [axis, component] of relative.entries())
			expect(component).toBeCloseTo(distance * ray.direction[axis]);
	} finally {
		content.delete();
	}
});

test('fills a tall portrait view by cropping the sides of a wide subject', () => {
	const bounds = { min: [-40, -10, 0], max: [40, 10, 2] } as const;
	const limit = fitCamera('plan', bounds, defaults.stageMinimumFitAspect);
	const phone = fitCamera('plan', bounds, 390 / 844);
	// Narrower than the limit, the visible height stays and only the width shrinks.
	expect(phone.halfHeight).toBeCloseTo(limit.halfHeight, 9);
	expect(phone.halfWidth).toBeLessThan(limit.halfWidth);
	expect(phone.halfWidth).toBeLessThan(40);
});

test('frames the same metric bounds in iso, plan and a portrait viewport', () => {
	const { bounds } = stageExample();
	const wide = fitCamera('iso', bounds, 2);
	const narrow = fitCamera('iso', bounds, 0.4);
	const plan = fitCamera('plan', bounds, 2);
	expect(wide.center).toEqual([0, 0, 2.3]);
	expect(narrow.center).toEqual(wide.center);
	expect(narrow.halfHeight).toBeGreaterThan(wide.halfHeight);
	expect(wide.eye[0]).toBeGreaterThan(0);
	expect(wide.eye[1]).toBeLessThan(0);
	expect(wide.eye[2]).toBeGreaterThan(wide.center[2]);
	expect(plan.up).toEqual([0, 1, 0]);
	expect(displacement(plan.center, plan.eye).slice(0, 2)).toEqual([0, 0]);
	expect(plan.halfHeight).toBeGreaterThan(1.5);
	for (const [x, y] of shadowPolygon(bounds)) {
		expect(Math.abs(x - plan.center[0])).toBeLessThan(plan.halfWidth);
		expect(Math.abs(y - plan.center[1])).toBeLessThan(plan.halfHeight);
	}
	expect(dotProduct(readView('iso').eye, readView('iso').eye)).toBeCloseTo(1);
});

test('fits every corner of kilometer-scale bounds in both landscape views', () => {
	const bounds = { min: [-1000, -1000, -3], max: [1000, 1000, 20] } as const;
	for (const view of ['iso', 'plan'] as const) {
		const camera = fitCamera(view, bounds, 16 / 9, true, {
			bearing: 0.384,
			elevation: 0.75,
			fill: 0.96
		});
		const depth = Math.hypot(...displacement(camera.center, camera.eye));
		expect(camera.halfWidth).toBeGreaterThan(1000);
		expect(camera.halfHeight).toBeGreaterThan(view === 'plan' ? 1000 : 820);
		expect(camera.near).toBeGreaterThan(0);
		expect(camera.near).toBeLessThan(depth);
		expect(camera.far).toBeGreaterThan(depth);
	}
});

test('zooms about the same orthographic center without changing bearing or elevation', () => {
	const { bounds } = stageExample();
	const regular = fitCamera('iso', bounds, 16 / 9, true);
	const zoomed = fitCamera('iso', bounds, 16 / 9, true, { zoom: 1.27 });
	expect(zoomed.center).toEqual(regular.center);
	expect(zoomed.eye).toEqual(regular.eye);
	expect(zoomed.halfWidth * 1.27).toBeCloseTo(regular.halfWidth);
	expect(zoomed.halfHeight * 1.27).toBeCloseTo(regular.halfHeight);
});

test('tilts the camera at close metric framing without moving the frame center', () => {
	const bounds = { min: [-2000, -1000, 0], max: [2000, 1000, 200] } as const;
	const fit = {
		width: 2000,
		elevation: 1,
		elevationAtWidth: (width: number) => (width <= 500 ? 0.3 : 1)
	};
	const overview = fitCamera('iso', bounds, 16 / 9, false, fit);
	const quarter = fitCamera('iso', bounds, 16 / 9, false, { ...fit, zoom: 4 });
	expect(quarter.center).toEqual(overview.center);
	expect(quarter.halfWidth).toBe(250);
	expect(quarter.eye[2] - quarter.center[2]).toBeLessThan(overview.eye[2] - overview.center[2]);
});

test('frames a focus box while retaining depth coverage for its surroundings', () => {
	const scene = { min: [-400, -200, -10], max: [400, 200, 130] } as const;
	const focus = { min: [120, -80, 0], max: [280, 80, 90] } as const;
	const { center, eye, near, far, halfWidth } = fitCamera('plan', scene, 2, true, { focus });
	expect(center).toEqual([200, 0, 45]);
	expect(halfWidth).toBeLessThan(fitCamera('plan', scene, 2, true).halfWidth);
	expect(eye[2] - near).toBeGreaterThan(scene.max[2]);
	expect(eye[2] - far).toBeLessThan(scene.min[2]);
});

test('builds a rotated box, triangulates both prism windings and preserves indexed meshes', () => {
	const box = shapeArrays({
		kind: 'box',
		center: [2, 3, 1],
		size: [4, 2, 2],
		rotation: Math.PI / 2
	});
	expect(box.positions).toHaveLength(24);
	expect(box.positions[0]).toBeCloseTo(3);
	expect(box.positions[1]).toBeCloseTo(1);
	expect(box.indices).toHaveLength(36);
	const triangle = [
		[0, 0],
		[2, 0],
		[0, 1]
	] as const;
	const prism = { kind: 'prism', polygon: triangle, base: 2, top: 3 } as const;
	expect(shapeArrays(prism)).toEqual(shapeArrays({ ...prism, polygon: [...triangle].reverse() }));
	expect(shapeArrays({ ...prism, polygon: [...triangle, triangle[0]] })).toEqual(
		shapeArrays(prism)
	);
	expect(shapeArrays(prism).indices).toHaveLength(24);
	expect(shapeArrays({ ...prism, top: prism.base }).indices).toHaveLength(3);

	const concave = {
		kind: 'prism',
		polygon: [
			[-23.125, 7],
			[8, 7],
			[8, 20],
			[1, 11],
			[-23.125, 20]
		],
		base: 4.125,
		top: 4.125
	} as const;
	expect(shapeArrays(concave).indices).toEqual([3, 4, 0, 1, 2, 3, 3, 0, 1]);

	const { shape } = stageExample().drawables[2];
	if (shape.kind !== 'mesh') throw new Error('Expected a mesh fixture');
	expect(shapeArrays(shape)).toEqual({ positions: shape.positions, indices: shape.indices });
});

test('applies one translucent paper treatment to every fill and preserves line-only parts', () => {
	const normal = readDisplay('normal');
	const transparency = readDisplay('transparency');
	const hull = 0.3;
	expect(normal('matte', hull).opacity).toBe(1);
	expect(normal('glass', hull).opacity).toBeLessThan(1);
	expect(normal('line', hull).opacity).toBe(0);
	expect(transparency('line', hull).opacity).toBe(0);
	expect(transparency('glass', hull)).toEqual(transparency('matte', hull));
	expect(transparency('gloss', hull)).toEqual(transparency('matte', hull));
	expect(transparency('matte', hull)).toEqual({ opacity: hull, paper: true });
});

test('rejects unknown view and display IDs, including inherited names', () => {
	const state = stageState(true, 'Test adapter');
	expect(() => state.setView('terrain' as View)).toThrow(RangeError);
	expect(() => readView('toString' as View)).toThrow(RangeError);
	expect(() => state.setDisplay('wireframe' as Display)).toThrow(RangeError);
});

test('replaces the drawable count and counts builds only on show', () => {
	const state = stageState(true, 'Test adapter');
	const { drawables } = stageExample();
	state.show(drawables, drawables.length);
	const before = state.read();
	state.setView('plan');
	state.setDisplay('transparency');
	expect(state.read()).toEqual({ ...before, view: 'plan', display: 'transparency' });
	state.show(drawables.slice(0, 1), 0);
	expect(state.read()).toMatchObject({ drawableCount: 1, geometryBuildCount: 6 });
	state.show([], 0);
	expect(state.read()).toMatchObject({ drawableCount: 0, geometryBuildCount: 6 });
	expect(before).toMatchObject({
		drawableCount: 6,
		geometryBuildCount: 6,
		geometryBatchCount: 1,
		view: 'iso'
	});
	expect(state.read().geometryBatchCount).toBe(1);
});

test('reports a missing WebGPU adapter through the public entry', async () => {
	await expect(Stage.create({ canvas: {} as HTMLCanvasElement })).rejects.toThrow(
		/WebGPU stage initialisation failed/
	);
});

test('retains geometry for the same ordered IDs and shape references', () => {
	const { drawables, newDrawables } = stageExample();
	const parts = drawables.map((drawable) => ({ drawable }));
	expect(hasSameGeometry(parts, newDrawables)).toBe(true);
	expect(
		hasSameGeometry(
			parts,
			drawables.map((drawable) => ({ ...drawable, visible: false }))
		)
	).toBe(true);
	expect(hasSameGeometry(parts, [...newDrawables].reverse())).toBe(false);
	expect(hasSameGeometry(parts, newDrawables.slice(1))).toBe(false);
	expect(hasSameGeometry(parts, structuredClone(newDrawables))).toBe(false);
});

test('keeps the gable ridge and drops the coplanar roof triangle seams', () => {
	const { positions, indices } = shapeArrays(stageExample().drawables[2].shape);
	const edges = edgeGeometry(positions, indices);
	expect(edges.instanceCount).toBe(9);
	expect(edges.attributes.edgeFront.count).toBe(9);
	edges.dispose();
});

test('casts the bounds outline 60 percent of its height away from the sun', () => {
	const { bounds } = stageExample();
	const projected = shadowPolygon(bounds);
	const corner = projected[3];
	const offset = Math.hypot(corner[0] - bounds.max[0], corner[1] - bounds.max[1]);
	expect(offset).toBeCloseTo(2.76);
	expect(projected.every((point) => point[2] === projected[0][2])).toBe(true);
});

test('a tower on a wide plinth casts a tapered strip, not its swept bounding box (MAT-2)', () => {
	const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
		[x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].flatMap((z) => [x, y, z])));
	const plinth = box(0, 0, 24, 18, -0.6, 0);
	const tower = box(6, 0, 18, 12, 0, 90);
	const bounds = { min: [0, 0, -0.6], max: [24, 18, 90] } as const;
	const swept = shadowPolygon(bounds);
	const cast = shadowPolygon(bounds, [castHull(plinth), castHull(tower)]);
	const reach = (points: readonly (readonly number[])[]) =>
		Math.max(...points.map(([x, y]) => Math.hypot(x - 12, y - 9)));
	const area = (points: readonly (readonly number[])[]) =>
		Math.abs(
			points.reduce((total, [x, y], i) => {
				const [nx, ny] = points[(i + 1) % points.length];
				return total + x * ny - nx * y;
			}, 0) / 2
		);
	// The full height still reaches the ground: the tower top casts 0.6 m per metre of height.
	expect(reach(cast)).toBeGreaterThan(90.6 * defaults.stageShadowReachPerM);
	expect(area(cast)).toBeLessThan(area(swept) * 0.75);
	expect(cast.every((point) => point[2] === cast[0][2])).toBe(true);
	// Interior points never change the outline.
	expect(castHull([...tower, 12, 6, 45])).toEqual(castHull(tower));
});

test('keeps the world point under the wheel and releases its listener on deletion', () => {
	const target = Object.assign(new EventTarget(), {
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 })
	});
	let fit: ViewFit | undefined;
	const navigation = stageNavigation(
		target as unknown as HTMLCanvasElement,
		() => 2,
		(next) => {
			fit = next;
		}
	);
	const wheel = () =>
		Object.assign(new Event('wheel', { cancelable: true }), {
			clientX: 150,
			clientY: 100,
			deltaMode: 0,
			deltaY: -Math.log(2) / 0.0017
		});
	target.dispatchEvent(wheel());
	expect(fit?.zoom).toBeCloseTo(2);
	expect(fit?.offset?.[0]).toBeCloseTo(50);
	expect(fit?.offset?.[1]).toBeCloseTo(0);
	navigation.reset();
	expect(fit).toEqual({});
	navigation.delete();
	target.dispatchEvent(wheel());
	expect(fit).toEqual({});
	expect(projectFocus('iso', {}, [])).toBeUndefined();
});

test('touch navigation preserves vertical scrolling and pairs fingers for anchored pan and pinch', () => {
	const target = new EventTarget();
	const listeners = new AbortController();
	const orbits: unknown[] = [];
	const pans: unknown[] = [];
	touchNavigation(
		target as unknown as HTMLCanvasElement,
		listeners.signal,
		() => 'orbit',
		() => false,
		(from, to) => orbits.push([from, to]),
		(from, to, ratio) => pans.push([from, to, ratio]),
		6
	);
	const touch = (type: string, ...points: readonly [number, number][]) =>
		target.dispatchEvent(
			Object.assign(new Event(type, { cancelable: true }), {
				targetTouches: points.map(([clientX, clientY]) => ({ clientX, clientY }))
			})
		);
	try {
		touch('touchstart', [10, 10]);
		expect(touch('touchmove', [12, 40])).toBe(true);
		expect(touch('touchmove', [80, 40])).toBe(true);
		expect(orbits).toHaveLength(0);
		touch('touchend');

		touch('touchstart', [10, 10]);
		expect(touch('touchmove', [14, 10])).toBe(true);
		expect(touch('touchmove', [40, 12])).toBe(false);
		expect(orbits).toEqual([
			[
				{ x: 10, y: 10 },
				{ x: 40, y: 12 }
			]
		]);

		touch('touchstart', [40, 12], [60, 12]);
		expect(pans).toHaveLength(0);
		expect(touch('touchmove', [45, 22], [85, 22])).toBe(false);
		expect(pans).toEqual([[{ x: 50, y: 12 }, { x: 65, y: 22 }, 2]]);
		touch('touchend', [85, 22]);
		expect(touch('touchmove', [105, 22])).toBe(true);
		expect(orbits).toHaveLength(1);
		touch('touchend');
		touch('touchstart', [10, 10]);
		expect(touch('touchmove', [40, 10])).toBe(false);
		expect(orbits).toHaveLength(2);
	} finally {
		listeners.abort();
	}
});

test('owns secondary drags and pans along the orbited frame without a frame reader', () => {
	const target = Object.assign(new EventTarget(), {
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
		focus: () => {},
		setPointerCapture: () => {}
	});
	let fit: ViewFit = {};
	const navigation = stageNavigation(
		target as unknown as HTMLCanvasElement,
		() => 2,
		(next) => (fit = next)
	);
	const pointer = (type: string, button: number, clientX: number, clientY: number) =>
		target.dispatchEvent(
			Object.assign(new Event(type), {
				pointerId: 1,
				pointerType: 'mouse',
				button,
				clientX,
				clientY
			})
		);
	try {
		pointer('pointerdown', 0, 100, 150);
		pointer('pointermove', 0, 200, 30);
		pointer('pointerup', 0, 200, 30);
		pointer('lostpointercapture', 0, 200, 30);
		expect(fit.orbit?.[1]).toBeGreaterThan(0);
		const frame = cameraFrame(fitCamera('iso', stageExample().bounds, 4 / 3, true, fit), 400);

		pointer('pointerdown', 2, 200, 150);
		expect(navigation.owns(1)).toBe(true);
		expect(navigation.owns(2)).toBe(false);
		pointer('pointermove', 2, 210, 165);
		const next = cameraFrame(fitCamera('iso', stageExample().bounds, 4 / 3, true, fit), 400);
		const translation = displacement(frame.center, next.center);
		expect(dotProduct(translation, frame.right)).toBeCloseTo(-20);
		expect(dotProduct(translation, frame.imageUp)).toBeCloseTo(30);
		expect(dotProduct(translation, frame.direction)).toBeCloseTo(0);
		pointer('pointerup', 2, 210, 165);
		expect(navigation.owns(1)).toBe(true);
		pointer('lostpointercapture', 2, 210, 165);
		expect(navigation.owns(1)).toBe(false);
	} finally {
		navigation.delete();
	}
});

test('keeps the ground point under the cursor when a zoom also lowers the camera', () => {
	// A 1,000 × 800 canvas zooms from a 2,400 m to a 1,200 m span; the camera pitch follows the span.
	const bounds = { min: [-1500, -1000, 0], max: [1500, 1000, 40] } as const;
	const base: ViewFit = {
		width: 2400,
		bearing: -0.42,
		elevationAtWidth: (width) =>
			((18 + 44 * Math.min(1, Math.max(0, (width - 500) / 1800))) * Math.PI) / 180
	};
	const frameOf = (value: Readonly<{ zoom: number; offset: readonly [number, number] }>) =>
		cameraFrame(fitCamera('iso', bounds, 1000 / 800, true, { ...base, ...value }), 1000);
	const target = Object.assign(new EventTarget(), {
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 })
	});
	let fit: ViewFit = {};
	stageNavigation(
		target as unknown as HTMLCanvasElement,
		() => 2.4,
		(next) => (fit = next),
		frameOf
	);
	const anchor = groundAt(frameOf({ zoom: 1, offset: [0, 0] }), [0, 100]);
	target.dispatchEvent(
		Object.assign(new Event('wheel', { cancelable: true }), {
			clientX: 500,
			clientY: 500,
			deltaMode: 0,
			deltaY: -Math.log(2) / 0.0017
		})
	);
	const after = frameOf({
		zoom: fit.zoom ?? 1,
		offset: [fit.offset?.[0] ?? 0, fit.offset?.[1] ?? 0]
	});
	expect(fit.zoom).toBeCloseTo(2);
	// The anchor projects back to the cursor pixel: no residual pan is needed.
	const [dx, dy] = anchoredPan(after, anchor, [0, 100]);
	expect(Math.abs(dx / after.metersPerPixel)).toBeLessThan(0.01);
	expect(Math.abs(dy / after.metersPerPixel)).toBeLessThan(0.01);
	// The earlier image-plane rule, offset −(100 px × 2.4 m) + 100 px × 1.2 m, drifts by many pixels.
	const naive = frameOf({ zoom: 2, offset: [0, -100 * 2.4 + 100 * 1.2] });
	const [, drift] = anchoredPan(naive, anchor, [0, 100]);
	expect(Math.abs(drift / naive.metersPerPixel)).toBeGreaterThan(5);
});

test.each(['iso', 'plan'] as const)(
	'orbits a panned %s frame around its target and resets to the named framing',
	(view) => {
		const bounds = stageExample().bounds;
		const target = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
			focus: () => {},
			setPointerCapture: () => {}
		});
		const frame = (fit: ViewFit) => {
			const [x, y] = fit.offset ?? [0, 0];
			const camera = fitCamera(view, bounds, 4 / 3, true, { ...fit, offset: [20 + x, 40 + y] });
			return cameraFrame(camera, 400);
		};
		let fit: ViewFit = {};
		const navigation = stageNavigation(
			target as unknown as HTMLCanvasElement,
			() => frame(fit).metersPerPixel,
			(next) => (fit = next),
			frame
		);
		const pointer = (type: string, clientX: number, clientY: number) =>
			target.dispatchEvent(
				Object.assign(new Event(type), {
					pointerId: 1,
					pointerType: 'mouse',
					button: 0,
					clientX,
					clientY
				})
			);
		try {
			const start = frame(fit);
			pointer('pointerdown', 200, 150);
			pointer('pointermove', 260, 120);
			pointer('pointerup', 260, 120);
			pointer('lostpointercapture', 260, 120);
			const orbited = frame(fit);
			expect(orbited.center).toEqual(start.center);
			expect(orbited.metersPerPixel).toBe(start.metersPerPixel);
			expect(orbited.direction).not.toEqual(start.direction);
			target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'r' }));
			expect(frame(fit)).toEqual(start);
		} finally {
			navigation.delete();
		}
	}
);

test('keeps a terrain point above the frame plane under the cursor through a tilting zoom', () => {
	// At relief 1 the cursor sees ground 100 m above the plane through the frame centre.
	const bounds = { min: [-1500, -1000, 0], max: [1500, 1000, 200] } as const;
	const base: ViewFit = {
		width: 2400,
		bearing: -0.42,
		elevationAtWidth: (width) =>
			((18 + 44 * Math.min(1, Math.max(0, (width - 500) / 1800))) * Math.PI) / 180
	};
	const raised = new Mesh(
		new BufferGeometry()
			.setAttribute(
				'position',
				new Float32BufferAttribute(
					[-5000, -5000, 200, 5000, -5000, 200, 5000, 5000, 200, -5000, 5000, 200],
					3
				)
			)
			.setIndex([0, 1, 2, 0, 2, 3]),
		new MeshBasicMaterial()
	);
	const planeOf = (value: Readonly<{ zoom: number; offset: readonly [number, number] }>) =>
		cameraFrame(fitCamera('iso', bounds, 1000 / 800, true, { ...base, ...value }), 1000);
	const frameOf = (value: Readonly<{ zoom: number; offset: readonly [number, number] }>) => ({
		...planeOf(value),
		hit: (point: Vec3, direction: Vec3) => rayHit([raised], point, direction)
	});
	const drift = (frames: (value: Parameters<typeof frameOf>[0]) => CameraFrame) => {
		const target = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 })
		});
		let fit: ViewFit = {};
		stageNavigation(
			target as unknown as HTMLCanvasElement,
			() => 2.4,
			(next) => (fit = next),
			frames
		);
		const anchor = groundAt(frameOf({ zoom: 1, offset: [0, 0] }), [0, 100]);
		expect(anchor[2]).toBeCloseTo(200, 6);
		target.dispatchEvent(
			Object.assign(new Event('wheel', { cancelable: true }), {
				clientX: 500,
				clientY: 500,
				deltaMode: 0,
				deltaY: -Math.log(2) / 0.0017
			})
		);
		const after = frameOf({
			zoom: fit.zoom ?? 1,
			offset: [fit.offset?.[0] ?? 0, fit.offset?.[1] ?? 0]
		});
		const [dx, dy] = anchoredPan(after, anchor, [0, 100]);
		return Math.hypot(dx, dy) / after.metersPerPixel;
	};
	expect(drift(frameOf)).toBeLessThan(0.01);
	// Anchoring on the centre plane instead lets the raised ground slide away from the cursor.
	expect(drift(planeOf)).toBeGreaterThan(5);
});

test('changes warped fill bounds without rewriting positions or normals', () => {
	const { content } = contentOf();
	const warp = { fill: [0, 0, 0, 0, 1, 0], amount: 0 };
	const wall: Drawable = {
		id: 'wall',
		color: '--paper',
		finish: 'matte',
		shape: { kind: 'mesh', positions: [0, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 1, 2] },
		warp
	};
	expect(content.show([wall])).toBe(1);
	content.update(appearance, false);
	const fill = required(content.parts[0].fill, 'dedicated warped fill');
	const { geometry } = fill.mesh;
	const position = geometry.getAttribute('position');
	const normal = geometry.getAttribute('normal');
	const positions = position.array.slice();
	const normals = normal.array.slice();
	const uploads = [position, normal].map((attribute) =>
		'data' in attribute ? attribute.data.version : attribute.version
	);
	const builds = content.chunkBuilds;
	expect(content.show([{ ...wall, warp: { ...warp, amount: 1 } }])).toBe(0);
	content.update(appearance, false);
	expect(content.clippingBounds.max[0]).toBeCloseTo(1);
	expect(geometry.boundingBox?.max.x).toBeCloseTo(1);
	expect(fill.mesh.geometry).toBe(geometry);
	expect(position.array).toEqual(positions);
	expect(normal.array).toEqual(normals);
	expect(
		[position, normal].map((attribute) =>
			'data' in attribute ? attribute.data.version : attribute.version
		)
	).toEqual(uploads);
	expect(readPartWarp(fill.mesh)).toBe(1);
	expect(content.chunkBuilds).toBe(builds);
	content.delete();
});

const ink = new Color();
function appearance({ vertical, fillAlpha, visible, occlude }: Drawable) {
	return {
		color: ink,
		strokeColor: ink,
		opacity: visible === false ? 0 : (fillAlpha ?? 1),
		strokeOpacity: 1,
		width: 1,
		hidden: 0,
		recede: 0,
		visible: visible !== false,
		veil:
			occlude === true &&
			visible !== false &&
			fillAlpha !== undefined &&
			fillAlpha > 0 &&
			fillAlpha < 1,
		...verticalTransform(vertical)
	};
}

function boxAt(id: string, x: number): Drawable {
	return {
		id,
		color: '--paper',
		finish: 'matte',
		creaseAngleRad: 0,
		shape: { kind: 'box', center: [x, 0, 1], size: [2, 2, 2], rotation: 0 }
	};
}

test('one edit repacks only its tile and retains the terrain and its hit surface', () => {
	const { content } = contentOf();
	const terrain = { ...boxAt('terrain', 0), finish: 'terrain' } as const;
	const left = boxAt('left', 10);
	const right = boxAt('right', 400);
	content.show([terrain, left, right]);
	content.update(appearance, true);
	const [oldTerrain] = content.parts;
	const oldChunks = content.group.children.filter((child) => child instanceof Group);
	const before = content.chunkBuilds;
	expect(content.show([terrain, boxAt('edited', 12), right])).toBe(1);
	content.update(appearance, false);
	expect(content.chunkBuilds - before).toBe(1);
	expect(content.group.children.filter((child) => child instanceof Group)).toHaveLength(
		oldChunks.length
	);
	for (const chunk of oldChunks) expect(chunk.parent).toBe(content.group);
	expect(content.parts[0]).toBe(oldTerrain);
	expect(content.hit([0, 0, 0], [0, 0, -1])).toEqual([0, 0, 2]);
	content.delete();
});

test('updates a matching terrain window in place and releases its buffers on replacement', () => {
	const { content } = contentOf();
	const field = { columns: 2, rows: 2, width: 2, depth: 2, samples: new Float32Array(16) };
	function terrain(height: number, terrainField: typeof field): Drawable {
		return {
			id: 'ground',
			color: '--paper',
			finish: 'terrain',
			shape: {
				kind: 'mesh',
				positions: [0, 0, height, 1, 0, height, 0, 1, height],
				indices: [0, 1, 2]
			},
			terrainField
		};
	}
	content.show([terrain(0, field)]);
	const fill = required(content.parts[0].fill, 'terrain fill');
	const atlas = required(fill.drawing.atlas, 'terrain atlas').image;
	const geometry = fill.mesh.geometry;
	const image = atlas.image;
	const version = atlas.version;
	let disposed = 0;
	atlas.addEventListener('dispose', () => disposed++);
	geometry.addEventListener('dispose', () => disposed++);

	content.show([terrain(4, { ...field, samples: new Float32Array(16).fill(1) })]);
	expect(content.parts[0].fill).toBe(fill);
	expect(fill.mesh.geometry).toBe(geometry);
	expect(atlas.image).toBe(image);
	expect(atlas.version).toBeGreaterThan(version);
	expect(image.data?.[0]).toBe(0x3c00); // Half-float encoding of 1.
	expect(content.hit([0.25, 0.25, 0], [0, 0, -1])).toEqual([0.25, 0.25, 4]);
	expect(disposed).toBe(0);

	content.show([terrain(4, { ...field, width: 3 })]);
	expect(disposed).toBe(2);
	content.delete();
	expect(disposed).toBe(2);
});

test('uploads the union of pending half-float edits and skips unchanged texels', () => {
	const columns = 8;
	const rows = 6;
	const samples = new Float32Array(columns * rows * 4);
	const atlas = projectTerrainField({ columns, rows, width: 70, depth: 50, samples });
	atlas.image.onUpdate?.(atlas.image);
	const version = atlas.image.version;
	const first = samples.slice();
	first[(2 * columns + 3) * 4] = 4;
	atlas.update(first);
	const second = first.slice();
	second[(3 * columns + 4) * 4 + 3] = 8;
	atlas.update(second);

	const writes: Array<{ origin: number[]; size: number[]; bytes: number; data: number[] }> = [];
	const renderer: Parameters<typeof atlas.flush>[0] = {
		copyTextureToTexture(source, destination, region, origin) {
			expect(destination).toBe(atlas.image);
			expect(region).toBeNull();
			if (!(source instanceof DataTexture)) throw new Error('Expected a data texture patch');
			const { data, width, height } = source.image;
			if (!data) throw new Error('Expected half-float patch data');
			writes.push({
				origin: origin?.toArray() ?? [],
				size: [width, height],
				bytes: data.byteLength,
				data: Array.from(data)
			});
		}
	};
	atlas.flush(renderer);
	atlas.update(second.slice());
	atlas.flush(renderer);
	expect(writes).toEqual([
		{
			origin: [3, 2],
			size: [2, 2],
			bytes: 32,
			data: [0x4400, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x4800]
		}
	]);
	expect(atlas.image.version).toBe(version);
	atlas.dispose();
});

test('picks the displaced triangles and retains the submitted field, warp and blend', () => {
	const { content } = contentOf();
	const samples = new Float32Array([1, 0, 0, 0, 3, 0, 0, 0, 5, 0, 0, 0, 9, 0, 0, 0]);
	const epoch = samples.map((value, i) => (i % 4 === 0 ? value + 8 : value));
	const terrain: Drawable = {
		id: 'field-ground',
		finish: 'terrain',
		color: '--paper',
		shape: {
			kind: 'mesh',
			positions: [-1, -1, 0, 0, -1, 0, -1, 0, 0, 0, 0, 0],
			indices: [0, 1, 2, 1, 3, 2]
		},
		terrainField: { columns: 2, rows: 2, width: 2, depth: 2, samples, displacement: { epoch } },
		heightScale: 2,
		warp: { fill: [2, 0, 2, 0, 2, 0, 2, 0], amount: 0 }
	};
	content.show([terrain]);
	const fill = required(content.parts[0].fill, 'terrain fill');
	const atlas = required(fill.drawing.atlas, 'terrain atlas');
	const geometry = fill.mesh.geometry;
	const position = geometry.getAttribute('position');
	const from: Vec3 = [-0.75, -0.75, 0];
	const down: Vec3 = [0, 0, -1];

	// The height is barycentric on the first triangle, rather than a field lookup at from.xy.
	const captured = content.captureGround();
	expect(captured.hit(from, down)).toEqual([-0.75, -0.75, 3.5]);
	const anchor = required(captured.locateGround(from, down), 'field anchor');
	const field = required(terrain.terrainField, 'field');
	const blended = {
		...terrain,
		terrainField: { ...field, displacement: { epoch, blend: 0.25 } },
		warp: { fill: required(terrain.warp, 'terrain warp').fill, amount: 0.5 }
	};
	const textureVersion = atlas.image.version;
	expect(content.show([blended])).toBe(0);
	expect(atlas.blend.value).toBe(0.25);
	expect(atlas.image.version).toBe(textureVersion);
	expect(fill.mesh.geometry).toBe(geometry);
	expect(geometry.getAttribute('position')).toBe(position);
	expect(captured.hit(from, down)).toEqual([-0.75, -0.75, 3.5]);
	expect(content.hit([0.25, -0.75, 0], down)).toEqual([0.25, -0.75, 7.5]);
	expect(displayTerrainAnchor(anchor, blended)).toEqual([0.25, -0.75, 7.5]);
	expect(content.clippingBounds.min).toEqual([0, -1, 6]);
	expect(content.clippingBounds.max).toEqual([1, 0, 13]);

	const renderedBlend = content.captureGround().hit;
	const edited = {
		...blended,
		terrainField: {
			...blended.terrainField,
			samples: samples.map((value, i) => (i % 4 === 0 ? value + 4 : value))
		}
	};
	expect(content.show([edited])).toBe(0);
	expect(fill.mesh.geometry).toBe(geometry);
	expect(renderedBlend([0.25, -0.75, 0], down)).toEqual([0.25, -0.75, 7.5]);
	expect(content.hit([0.25, -0.75, 0], down)).toEqual([0.25, -0.75, 13.5]);
	content.delete();
});

test('opposite 0–100 m terrain fields cast a flat 50 m shadow at their midpoint (MAT-2)', () => {
	const { content } = contentOf();
	const samples = new Float32Array([0, 0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0]);
	const epoch = new Float32Array([100, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0]);
	const terrain: Drawable = {
		id: 'opposite-slopes',
		color: '--paper',
		finish: 'terrain',
		shape: {
			kind: 'mesh',
			positions: [-100, -100, 0, 100, -100, 0, 100, 100, 0, -100, 100, 0],
			indices: [0, 1, 2, 0, 2, 3]
		},
		terrainField: { columns: 2, rows: 2, width: 200, depth: 200, samples, displacement: { epoch } }
	};
	const at = (blend: number): Drawable => ({
		...terrain,
		terrainField: {
			...required(terrain.terrainField, 'terrain field'),
			displacement: { epoch, blend }
		}
	});
	const shadow = () => required(content.ground, 'ground cast').shadow.geometry.attributes.position;
	try {
		content.show([at(0)]);
		expect(content.bounds.min[2]).toBe(0);
		expect(content.bounds.max[2]).toBe(100);
		const fromFirst = Array.from(shadow().array);
		content.show([at(1)]);
		expect(content.bounds.min[2]).toBe(0);
		expect(content.bounds.max[2]).toBe(100);
		expect(Array.from(shadow().array)).not.toEqual(fromFirst);

		content.show([at(0.5)]);
		expect(content.bounds.min[2]).toBe(50);
		expect(content.bounds.max[2]).toBe(50);
		const positions = shadow();
		const z = Math.fround(50 - defaults.stageShadowOffsetM);
		expect(Array.from(positions.array)).toEqual([
			-100,
			-100,
			z,
			100,
			-100,
			z,
			100,
			100,
			z,
			-100,
			100,
			z
		]);
	} finally {
		content.delete();
	}
});

test('unused indexed terrain vertices do not extend displaced bounds or the shadow (MAT-2)', () => {
	const { content } = contentOf();
	const samples = new Float32Array([50, 0, 0, 0, 50, 0, 0, 0, 100, 0, 0, 0, 50, 0, 0, 0]);
	try {
		content.show([
			{
				id: 'indexed-terrain',
				color: '--paper',
				finish: 'terrain',
				shape: {
					kind: 'mesh',
					positions: [-100, -100, 0, 100, -100, 0, 100, 100, 0, -100, 100, 0],
					indices: [0, 1, 2]
				},
				terrainField: {
					columns: 2,
					rows: 2,
					width: 200,
					depth: 200,
					samples,
					displacement: {}
				}
			}
		]);
		expect(content.bounds.min[2]).toBe(50);
		expect(content.bounds.max[2]).toBe(50);
		const shadow = required(content.ground, 'ground cast').shadow.geometry.attributes.position;
		const z = Math.fround(50 - defaults.stageShadowOffsetM);
		expect(Array.from(shadow.array)).toEqual([-100, -100, z, 100, -100, z, 100, 100, z]);
	} finally {
		content.delete();
	}
});

test('displaced terrain rejects out-of-range mesh indices atomically without leaking earlier meshes', () => {
	const { content } = contentOf();
	const countTerrainMeshes = () => {
		let count = 0;
		content.group.traverse((child) => {
			if (
				child instanceof Mesh &&
				!(child instanceof LineSegments2) &&
				child.renderOrder !== defaults.stageShadowOrder
			)
				count++;
		});
		return count;
	};
	const validTerrain: Drawable = {
		id: 'valid-terrain',
		color: '--paper',
		finish: 'terrain',
		shape: {
			kind: 'mesh',
			positions: [-100, -100, 0, 100, -100, 0, 100, 100, 0],
			indices: [0, 1, 2]
		},
		terrainField: {
			columns: 2,
			rows: 2,
			width: 200,
			depth: 200,
			samples: new Float32Array(16),
			displacement: {}
		}
	};
	const invalidTerrain: Drawable = {
		...validTerrain,
		id: 'invalid-index-terrain',
		shape: {
			kind: 'mesh',
			positions: [-100, -100, 0, 100, -100, 0, 100, 100, 0],
			indices: [0, 1, 7]
		}
	};
	const badCrease: Drawable = {
		...validTerrain,
		id: 'invalid-crease-terrain',
		terrainField: undefined,
		creaseAngleRad: 0.5,
		creaseGroups: [1]
	};
	try {
		expect(() => content.show([validTerrain, invalidTerrain])).toThrow(RangeError);
		expect(content.parts).toHaveLength(0);
		expect(countTerrainMeshes()).toBe(0);
		expect(content.captureGround().locateGround([50, -50, 20], [0, 0, -1])).toBeUndefined();
		content.show([validTerrain]);
		expect(content.parts).toHaveLength(1);
		expect(countTerrainMeshes()).toBe(1);
		expect(() => content.show([{ ...validTerrain, visible: false }, badCrease])).toThrow(
			RangeError
		);
		expect(content.parts).toHaveLength(1);
		expect(content.parts[0].drawable.visible).not.toBe(false);
		expect(countTerrainMeshes()).toBe(1);
	} finally {
		content.delete();
	}
});

test('captureGround preserves terrain insertion order across reordered show lists', () => {
	const { content } = contentOf();
	const sheet = (id: string): Drawable => ({
		id,
		color: '--paper',
		finish: 'terrain',
		shape: {
			kind: 'mesh',
			positions: [-10, -10, 0, 10, -10, 0, 10, 10, 0, -10, 10, 0],
			indices: [0, 1, 2, 0, 2, 3]
		}
	});
	const first = sheet('terrain-a');
	const second = sheet('terrain-b');
	try {
		content.show([first, second]);
		const before = content.captureGround().locateGround([0, 0, 20], [0, 0, -1]);
		expect(before?.index).toBe(0);
		content.show([second, first]);
		const after = content.captureGround().locateGround([0, 0, 20], [0, 0, -1]);
		expect(after?.index).toBe(1);
	} finally {
		content.delete();
	}
});

test('a terrain replaced in place recasts its shadow from the new heights (MAT-2)', () => {
	const field = { columns: 2, rows: 2, width: 2, depth: 2, samples: new Float32Array(16) };
	const terrain = (height: number): Drawable => ({
		id: 'ground',
		color: '--paper',
		finish: 'terrain',
		shape: {
			kind: 'mesh',
			positions: [0, 0, height, 1, 0, height, 0, 1, height],
			indices: [0, 1, 2]
		},
		terrainField: field
	});
	const shadowOf = (content: ReturnType<typeof contentOf>['content']) => {
		let shadow: number[] | undefined;
		content.group.traverse((child) => {
			if (child instanceof Mesh && child.renderOrder === defaults.stageShadowOrder)
				shadow = Array.from(child.geometry.getAttribute('position').array as ArrayLike<number>);
		});
		return required(shadow, 'ground shadow');
	};
	const replaced = contentOf().content;
	replaced.show([terrain(0)]);
	const geometry = required(replaced.parts[0].fill, 'terrain fill').mesh.geometry;
	replaced.show([terrain(4)]);
	expect(required(replaced.parts[0].fill, 'terrain fill').mesh.geometry).toBe(geometry);
	const fresh = contentOf().content;
	fresh.show([terrain(4)]);
	expect(shadowOf(replaced)).toEqual(shadowOf(fresh));
	replaced.delete();
	fresh.delete();
});

test('reconciles a moving hover marker without reattaching fixed children', () => {
	const { content } = contentOf();
	const background: Drawable[] = Array.from({ length: 519 }, (_, i) => ({
		...boxAt(`body/${i}`, 2 + i / 4),
		fillAlpha: i % 128 === 0 ? 0.5 : 1
	}));
	const markers = [25, 30].map((x): Drawable => ({
		id: 'hover',
		color: '--ink',
		finish: 'line',
		shape: { kind: 'mesh', positions: [], indices: [] },
		strokeSegments: [x, 0, 1, x + 1, 1, 1]
	}));
	background.push({ ...markers[0], id: 'fixed-trace', strokeSegments: [0, 0, 1, 2, 2, 1] });
	const put = (marker: Drawable) => {
		content.show([...background, marker]);
		content.update(appearance, false);
	};
	put(markers[0]);
	const fixed = new Map<Object3D, Object3D>();
	let adds = 0;
	let removes = 0;
	content.group.traverse((child) => {
		if (!child.parent || child === content.group) return;
		fixed.set(child, child.parent);
		child.addEventListener('added', () => adds++);
		child.addEventListener('removed', () => removes++);
	});

	put(markers[1]);
	put(markers[0]);
	expect(fixed.size).toBeGreaterThan(5);
	expect(adds).toBe(0);
	expect(removes).toBe(0);
	for (const [child, parent] of fixed) expect(child.parent).toBe(parent);
	content.delete();
});

test.each([true, false])('packs exact fill and stroke buffers (smooth: %s)', (smooth) => {
	const content = createContent(strokeMaterials(smooth), drawingPalette(), smooth);
	const drawables = [boxAt('first', 4), boxAt('second', 10)];
	expect(content.show(drawables)).toBe(2);
	content.update(appearance, false);

	const tile = required(content.parts[0].chunk?.group, 'packed tile');
	const fill = required(
		tile.children.find(
			(child): child is Mesh => child instanceof Mesh && !(child instanceof LineSegments2)
		),
		'fill pass'
	);
	const line = required(
		tile.children.find((child) => child instanceof LineSegments2),
		'stroke pass'
	);
	const positions: number[] = [];
	const indices: number[] = [];
	const owners: number[] = [];
	for (const { drawable, row } of content.parts) {
		const arrays = shapeArrays(drawable.shape);
		const offset = owners.length;
		const points = smooth
			? arrays.positions
			: arrays.indices.flatMap((index) => arrays.positions.slice(index * 3, index * 3 + 3));
		positions.push(...points);
		indices.push(...arrays.indices.map((index, i) => offset + (smooth ? index : i)));
		owners.push(...Array<number>(points.length / 3).fill(row));
	}
	const fillGeometry = fill.geometry;
	expect(fillGeometry.getAttribute('position').array).toEqual(new Float32Array(positions));
	expect(fillGeometry.getAttribute('aPartIndex').array).toEqual(new Uint32Array(owners));
	expect(fillGeometry.index?.array).toEqual(new Uint16Array(indices));
	const reference = new BufferGeometry()
		.setAttribute('position', new Float32BufferAttribute(positions, 3))
		.setIndex(indices);
	reference.computeVertexNormals();
	expect(fillGeometry.getAttribute('normal').array).toEqual(reference.getAttribute('normal').array);
	reference.dispose();

	const sources = content.parts.flatMap(({ sources }) => sources.map(({ edges }) => edges));
	const strokeGeometry = line.geometry;
	expect(segmentData(strokeGeometry).array).toEqual(
		new Float32Array(sources.flatMap(({ segments }) => [...segments]))
	);
	expect(strokeGeometry.getAttribute('edgeFront').array).toEqual(
		new Float32Array(sources.flatMap(({ fronts }) => [...fronts]))
	);
	expect(strokeGeometry.getAttribute('edgeBack').array).toEqual(
		new Float32Array(sources.flatMap(({ backs }) => [...backs]))
	);
	expect(strokeGeometry.getAttribute('aPartIndex').array).toEqual(
		new Uint32Array(
			content.parts.flatMap(({ row, sources }) =>
				sources.flatMap(({ edges }) => Array<number>(edges.segments.length / 6).fill(row))
			)
		)
	);

	const packs = content.chunkBuilds;
	const tinted = drawables.map((part) => ({
		...part,
		color: '--ink' as const,
		grain: { amount: 0.2, cellM: 1 }
	}));
	expect(hasSameGeometry(content.parts, tinted)).toBe(true);
	expect(content.show(tinted)).toBe(0);
	content.update((part) => ({ ...appearance(part), color: new Color('black') }), false);
	expect(content.chunkBuilds).toBe(packs);
	expect(fill.geometry).toBe(fillGeometry);
	expect(line.geometry).toBe(strokeGeometry);
	content.delete();
});

test('moving to sorted alpha and back retains the geometry and tile build count', () => {
	const { content } = contentOf();
	const part = boxAt('body', 4);
	content.show([part]);
	content.update(appearance, true);
	const before = content.chunkBuilds;
	const chunk = content.group.children.find((child) =>
		child.children.some((object) => object instanceof Mesh)
	);
	if (!chunk) throw new Error('Expected a packed tile');
	const [opaque] = chunk.children;
	const triangleBuffer = (opaque as Mesh).geometry.index;
	expect(content.show([{ ...part, fillAlpha: 0.5 }])).toBe(0);
	content.update(appearance, true);
	const alpha = chunk.children.find(
		(object) =>
			object.visible &&
			object instanceof Mesh &&
			object.material.transparent &&
			object.geometry.index === triangleBuffer
	);
	expect(alpha).toBeDefined();
	expect((alpha as Mesh).geometry.index).toBe(triangleBuffer);
	expect(content.show([part])).toBe(0);
	content.update(appearance, true);
	expect(content.chunkBuilds).toBe(before);
	expect(alpha?.parent).toBeNull();
	expect((alpha as Mesh).geometry.index).toBeNull();
	expect((opaque as Mesh).geometry.index).toBe(triangleBuffer);
	content.delete();
});

test('restores the tie order of a released translucent range', () => {
	const content = createContent(strokeMaterials(false), drawingPalette(), false);
	const first = { ...boxAt('first', 4), fillAlpha: 0.5 };
	const second = { ...boxAt('second', 4), fillAlpha: 0.5 };
	content.show([first, second]);
	content.update(appearance, false);
	const tile = content.parts[0].chunk?.group;
	if (!tile) throw new Error('Expected a packed tile');
	const alpha = () =>
		tile.children.filter(
			(child) => child instanceof Mesh && child.renderOrder === 0 && child.material.transparent
		);
	const [a, b] = alpha();
	const item = (object: Object3D) => ({
		object,
		id: object.id,
		z: 0,
		groupOrder: 0,
		renderOrder: object.renderOrder
	});
	expect(sortTranslucent(item(a), item(b))).toBeLessThan(0);
	content.style([{ ...first, fillAlpha: 1 }, second]);
	content.update(appearance, false);
	expect(alpha().map(({ id }) => id)).toEqual([b.id]);
	content.style([first, second]);
	content.update(appearance, false);
	const [, restored] = alpha();
	expect(restored.id).not.toBe(a.id);
	expect(sortTranslucent(item(restored), item(b))).toBeLessThan(0);
	content.delete();
});

test('warped and vertically transformed terrain and its anchor agree at the displayed height', () => {
	const { content } = contentOf();
	const body = boxAt('body', 4);
	const warp = { fill: [4, 0, 4, 0, 4, 0], amount: 0 };
	const terrain: Drawable = {
		id: 'terrain',
		color: '--paper',
		finish: 'terrain',
		boundaryStroke: true,
		shape: { kind: 'mesh', positions: [-1, -1, 2, 1, -1, 2, 0, 1, 2], indices: [0, 1, 2] },
		warp
	};
	content.show([terrain, body]);
	content.update(appearance, true);
	const before = content.chunkBuilds;
	expect(content.hit([4, 0, 0], [0, 0, -1])).toBeUndefined();
	const moved = {
		...terrain,
		warp: { ...warp, amount: 1 },
		vertical: { scale: 3, pivot: 1, offset: 5 }
	};
	content.style([moved, body]);
	expect(content.clippingBounds.max[2]).toBe(9);
	content.update(appearance, false);
	expect(content.hit([4, 0, 0], [0, 0, -1])).toEqual([4, 0, 9]);
	const anchor = required(
		content.captureGround().locateGround([4, 0, 0], [0, 0, -1]),
		'terrain anchor'
	);
	expect(displayTerrainAnchor(anchor, moved)).toEqual([4, 0, 9]);
	const part = content.parts[0];
	const fill = required(part.fill, 'terrain fill');
	const line = part.individual[0].line;
	const vertices = fill.mesh.geometry.attributes.position;
	if ('data' in vertices) throw new Error('Expected a plain terrain position attribute');
	const endpoints = segmentData(line.geometry);
	const versions = [vertices.version, endpoints.version];
	content.style([{ ...moved, vertical: { ...moved.vertical, offset: 8 } }, body]);
	content.update(appearance, false);
	expect([fill.mesh.position.z, line.position.z]).toEqual([6, 6]);
	expect([vertices.version, endpoints.version]).toEqual(versions);
	content.style([{ ...moved, section: { normal: [1, 0, 0], constant: -3 } }, body]);
	content.update(appearance, false);
	expect(content.hit([4, 0, 0], [0, 0, -1])).toBeUndefined();
	expect(content.chunkBuilds).toBe(before);
	content.delete();
});

test('detaches large child lists and closes repeatedly without spreading them into remove', () => {
	for (let run = 0; run < 2; run++) {
		const { content } = contentOf();
		const children = Array.from({ length: 130_000 }, () => new Object3D());
		content.group.children = children;
		for (const child of children) child.parent = content.group;
		const last = children.at(-1);
		detachChildren(content.group);
		expect(last?.parent).toBeNull();
		expect(content.group.children).toHaveLength(0);
		content.delete();
	}
});

test('extracts the same strokes from touching bodies when their crease groups are merged', () => {
	const left = boxAt('left', -1);
	const right = boxAt('right', 1);
	const a = shapeArrays(left.shape);
	const b = shapeArrays(right.shape);
	const project = (part: Drawable) =>
		projectPart(
			part,
			individualMaterials(strokeMaterials(true), true, uniform(0)),
			drawingPalette(),
			true
		);
	const merged = project({
		...left,
		creaseGroups: [a.indices.length, a.indices.length + b.indices.length],
		shape: {
			kind: 'mesh',
			positions: [...a.positions, ...b.positions],
			indices: [...a.indices, ...b.indices.map((i) => i + a.positions.length / 3)]
		}
	});
	const sources = [project(left), project(right)];
	for (const key of ['segments', 'fronts', 'backs'] as const)
		expect([...merged.sources[0].edges[key]]).toEqual(
			sources.flatMap(({ sources }) => [...sources[0].edges[key]])
		);
});

test('style rows retain earlier data through growth and recycle released indices', () => {
	const rows = createRows();
	const part = boxAt('body', 1);
	const first = rows.allocate();
	rows.write(first, part, { ...appearance(part), opacity: 0.5 });
	const before = rows.buffer.value;
	let beforeDisposed = 0;
	before.addEventListener('dispose', () => beforeDisposed++);
	const rowSize = 28;
	const snapshot = [...before.array.slice(0, rowSize)];
	const second = rows.allocate();
	const grown = rows.buffer.value;
	let grownDisposed = 0;
	grown.addEventListener('dispose', () => grownDisposed++);
	expect(grown).not.toBe(before);
	expect(beforeDisposed).toBe(1);
	const hidden = { ...part, visible: false };
	rows.write(second, hidden, appearance(hidden));
	expect([...grown.array.slice(0, rowSize)]).toEqual(snapshot);
	expect(grown.array[rowSize + 3]).toBe(0);
	expect(grown.array[rowSize + 19]).toBe(0);
	rows.release(second);
	expect(rows.allocate()).toBe(second);
	rows.write(second, part, { ...appearance(part), planar: [1, 0, 0, 1, 2, 3] });
	expect(grown.array[rowSize + 19]).toBe(1);
	expect(grown.array[rowSize + 26]).toBe(2);
	rows.write(second, part, appearance(part));
	expect(grown.array[rowSize + 26]).toBe(0);
	expect([...grown.array.slice(0, rowSize)]).toEqual(snapshot);
	rows.delete();
	expect(grownDisposed).toBe(1);
});

test('timeline bounds are finite float32 values and reuse existing chunk geometry', () => {
	const rows = createRows();
	const row = rows.allocate();
	const base = boxAt('dated', 0);
	const dated = { ...base, time: { born: -6200, died: 1955 } };
	rows.write(row, dated, appearance(dated));
	expect([...rows.buffer.value.array.slice(24, 26)]).toEqual([-6200, 1955]);
	expect([-6201, -6200, 1954, 1955].map((year) => visibleAt(dated.time, year))).toEqual([
		false,
		true,
		true,
		false
	]);
	rows.write(row, base, appearance(base));
	expect([...rows.buffer.value.array.slice(24, 26)]).toEqual([-timeLimit, timeLimit]);
	expect(visibleAt({ born: 2030 }, 2030)).toBe(true);
	rows.delete();

	const content = createContent(strokeMaterials(true), drawingPalette(), true);
	content.show([dated, { ...base, time: { born: 2030 } }]);
	content.update(appearance, false);
	const builds = content.chunkBuilds;
	const parts = content.parts;
	expect(content.setYear(-6200)).toBe(true);
	expect(content.setYear(1955)).toBe(true);
	expect(content.setYear(2030)).toBe(true);
	expect(content.setYear(2030)).toBe(false);
	content.update(appearance, false);
	expect(content.parts).toBe(parts);
	expect(content.chunkBuilds).toBe(builds);
	expect(() => content.setYear(Infinity)).toThrow(RangeError);
	content.delete();
});

test('the automatic ground cast includes dated buildings only from birth to death (MAT-2)', () => {
	const permanent = boxAt('permanent', 0);
	const building = boxAt('building', 10);
	const timed = contentOf().content;
	const reference = contentOf().content;
	const shadow = (content: typeof timed) =>
		Array.from(required(content.ground, 'ground cast').shadow.geometry.attributes.position.array);
	try {
		timed.show([permanent, { ...building, time: { born: 1, died: 3 } }]);
		reference.show([permanent]);
		const permanentCast = shadow(reference);
		reference.show([permanent, building]);
		const activeCast = shadow(reference);
		expect(activeCast).not.toEqual(permanentCast);
		for (const [year, expected] of [
			[0, permanentCast],
			[1, activeCast],
			[2, activeCast],
			[3, permanentCast],
			[1, activeCast]
		] as const) {
			timed.setYear(year);
			timed.prepareYear();
			expect(shadow(timed)).toEqual(expected);
		}
		// Editing an interval on retained geometry also refreshes the cast.
		timed.style([permanent, { ...building, time: { born: 2 } }]);
		expect(shadow(timed)).toEqual(permanentCast);
		expect(timed.show([{ ...building, time: { born: 2 } }])).toBe(0);
		expect(timed.ground).toBeUndefined();
		timed.setYear(2);
		timed.prepareYear();
		expect(timed.ground).toBeDefined();
	} finally {
		timed.delete();
		reference.delete();
	}
});

test('dissection rows combine the pivot and offset and clear invalid or removed planes', () => {
	const rows = createRows();
	const id = rows.allocate();
	const part = {
		...boxAt('cut', 0),
		vertical: { scale: 2, pivot: 3, offset: 5 },
		section: { normal: [0, 2, 0], constant: -12 }
	} as const;
	rows.write(id, part, appearance(part));
	const { array } = rows.buffer.value;
	expect([...array.slice(8, 10)]).toEqual([2, 2]);
	expect(4 * array[8] + array[9]).toBe(10);
	expect([...array.slice(20, 24)]).toEqual([0, 1, 0, -6]);
	const moved = { ...part, section: { ...part.section, constant: 4 } };
	rows.write(id, moved, appearance(moved));
	expect([...array.slice(20, 24)]).toEqual([0, 1, 0, 2]);
	const tinyNormal = { ...part, section: { normal: [1e-40, 0, 0] as const, constant: 1 } };
	rows.write(id, tinyNormal, appearance(tinyNormal));
	expect([...array.slice(20, 24)].every(Number.isFinite)).toBe(true);
	expect(array[23]).toBeGreaterThan(0);
	for (const section of [
		undefined,
		{ normal: [0, 0, 0], constant: 1 },
		{ ...part.section, constant: NaN }
	] as const) {
		rows.write(id, { ...part, section }, appearance(part));
		expect([...array.slice(20, 24)]).toEqual([0, 0, 0, 0]);
	}
	rows.delete();
});

test('exploding and cutting retained massing slices leave fill and stroke uploads untouched', () => {
	const space = createCellSpace({
		id: 'section-plot',
		corners: [
			{ id: 'a', position: [0, 0] },
			{ id: 'b', position: [24, 0] },
			{ id: 'c', position: [24, 24] },
			{ id: 'd', position: [0, 24] }
		],
		frontage: [parcelEdgeId('a', 'b')],
		baseZ: 0,
		storeyCount: 5
	});
	const house = createHouseCourt(space, { height: 17.5, width: 32, complexity: 0, seed: 7 });
	const setback = createSetbackMassing(space, createMassing(house), { startStorey: 2, depth: 1 });
	const { massing } = createPorousMassing(space, setback, { ratio: 0.2 });
	const drawables: Drawable[] = createMassingParts(space, massing).map(({ id, shape }, i) => ({
		id,
		shape,
		color: '--paper',
		finish: 'matte',
		vertical: { scale: 1.5, pivot: 3 },
		strokeSegments: i === 0 ? [0, 0, 0, 2, 0, 0] : undefined
	}));
	expect(drawables.length).toBeGreaterThan(1);
	const content = createContent(strokeMaterials(), drawingPalette(), false);
	expect(content.show(drawables)).toBe(drawables.length);
	content.update(appearance, false);
	const packs = content.chunkBuilds;
	const meshes = required(content.parts[0].chunk, 'massing tile').group.children;
	const passes = meshes.filter((mesh): mesh is Mesh => mesh instanceof Mesh);
	expect(passes.filter((mesh) => mesh instanceof LineSegments2)).toHaveLength(4);
	function buffers() {
		return passes.map(({ geometry }) => ({
			id: geometry.id,
			versions: Object.values(geometry.attributes).map((attribute) =>
				'data' in attribute ? attribute.data.version : attribute.version
			),
			index: geometry.index?.version
		}));
	}
	const retained = buffers();
	const high = content.clippingBounds.max[2];
	const exploded = drawables.map((part) => ({
		...part,
		vertical: { scale: 1.5, pivot: 3, offset: 6 }
	}));
	for (const next of [
		exploded,
		...[-4, -8].map((constant) =>
			exploded.map((part) => ({
				...part,
				section: { normal: [0, 1, 0] as const, constant }
			}))
		),
		exploded
	]) {
		expect(hasSameGeometry(content.parts, next)).toBe(true);
		expect(content.show(next)).toBe(0);
		content.update(appearance, false);
		expect(content.chunkBuilds).toBe(packs);
		expect(buffers()).toEqual(retained);
		expect(content.clippingBounds.max[2]).toBe(high + 6);
	}
	content.delete();
});

test('a mixed tile retains the visible stroke pass and disposes a removed veil independently', () => {
	const content = createContent(strokeMaterials(false), drawingPalette(), false);
	const tinted = { ...boxAt('tinted', 5), fillAlpha: 0.5, occlude: true };
	const hidden = { ...boxAt('hidden', 10), visible: false };
	content.show([tinted, hidden]);
	content.update(appearance, true);
	const tile = content.parts[0].chunk?.group;
	if (!tile) throw new Error('Expected a packed tile');
	const passes = tile.children.slice();
	const veil = passes.find((child) => child.renderOrder === 6);
	if (!(veil instanceof Mesh)) throw new Error('Expected a depth-only mesh');
	expect(
		passes.filter((child) => [2, 3].includes(child.renderOrder) && child.visible)
	).toHaveLength(2);
	let released = 0;
	veil.addEventListener('dispose', () => released++);
	const builds = content.chunkBuilds;
	content.style([{ ...tinted, occlude: false }, hidden]);
	content.update(appearance, false);
	expect(released).toBe(1);
	expect(veil.parent).toBeNull();
	expect(content.chunkBuilds).toBe(builds);
	const retained = tile.children.slice();
	const opaque = retained.find((child) => child instanceof Mesh && !child.material.transparent);
	if (!(opaque instanceof Mesh)) throw new Error('Expected an opaque fill pass');
	const before = opaque.geometry.id;
	for (const child of retained) child.addEventListener('dispose', () => released++);
	content.show([tinted, boxAt('changed', 11)]);
	content.update(appearance, false);
	expect(released).toBe(1);
	expect(opaque.geometry.id).toBe(before);
	for (const child of retained) expect(child.parent?.id).toBe(tile.id);
	content.delete();
	expect(released).toBe(passes.length);
});

test('removing a veil from an individually drawn surface releases it and keeps the fill', () => {
	const { content } = contentOf();
	const terrain = {
		...boxAt('terrain', 0),
		finish: 'terrain',
		fillAlpha: 0.5,
		occlude: true
	} as const;
	content.show([terrain]);
	content.update(appearance, true);
	const fill = content.parts[0].fill;
	const veil = fill?.veil;
	if (!fill || !veil) throw new Error('Expected a depth-only terrain veil');
	let released = 0;
	veil.addEventListener('dispose', () => released++);
	content.style([{ ...terrain, occlude: false }]);
	content.update(appearance, false);
	expect(released).toBe(1);
	expect(veil.parent).toBeNull();
	expect(content.parts[0].fill).toBe(fill);
	expect(fill.veil).toBeUndefined();
	content.delete();
});

test.each([true, false])(
	'warps generated stroke endpoints with their fill (landscape %s)',
	(landscape) => {
		const content = createContent(strokeMaterials(landscape), drawingPalette(), landscape);
		const shape = {
			kind: 'mesh',
			positions: [0, 0, 0, 0, 1, 0, 0, 0, 1],
			indices: [0, 1, 2]
		} as const;
		const warp = { fill: [4, 0, 1, 2, -1, 0], amount: 0 };
		const part = { ...boxAt('wall', 0), shape, warp };
		content.show([part]);
		const { fill, individual } = content.parts[0];
		if (!fill) throw new Error('Expected a dedicated warped fill');
		const geometry = individual[0].line.geometry;
		const data = segmentData(geometry);
		const endpoints = data.array.slice();
		const version = data.version;
		content.style([{ ...part, warp: { ...warp, amount: 1 } }]);
		expect(readPartWarp(fill.mesh)).toBe(1);
		expect(geometry.boundingBox?.min.toArray()).toEqual([-1, 0, 0]);
		expect(geometry.boundingBox?.max.toArray()).toEqual([4, 3, 1]);
		const offsets = (name: string) => {
			const attribute = geometry.getAttribute(name);
			return Array.from({ length: attribute.count }, (_, i) => [
				attribute.getX(i),
				attribute.getY(i)
			]);
		};
		expect(offsets('warpStartOffset')).toEqual([
			[4, 0],
			[1, 2],
			[-1, 0]
		]);
		expect(offsets('warpEndOffset')).toEqual([
			[1, 2],
			[-1, 0],
			[4, 0]
		]);
		expect(data.array).toEqual(endpoints);
		expect(data.version).toBe(version);
		content.delete();
	}
);

test('routes wide stroke-only overlays to the background and local strokes by their midpoint', () => {
	const line = {
		...boxAt('outline', 0),
		shape: { kind: 'mesh', positions: [], indices: [] },
		finish: 'line'
	} as const;
	const tile = (strokeSegments: number[]) =>
		chunkKey(
			projectPart(
				{ ...line, strokeSegments },
				individualMaterials(strokeMaterials(true), true, uniform(0)),
				drawingPalette(),
				true
			)
		);
	expect(tile([10, 20, 0, 410, 20, 0])).toBe('background');
	expect(tile([180, 20, 0, 220, 20, 0])).toBe('1/0');
});

test('applies custom zoom limits to navigation', () => {
	const target = Object.assign(new EventTarget(), {
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 })
	});
	let fit: ViewFit | undefined;
	const navigation = stageNavigation(
		target as unknown as HTMLCanvasElement,
		() => 2,
		(next) => {
			fit = next;
		},
		undefined,
		undefined,
		{ minZoom: 0.8, maxZoom: 1.2 }
	);
	const key = (value: string) =>
		target.dispatchEvent(Object.assign(new Event('keydown'), { key: value }));
	key('+');
	expect(fit?.zoom).toBe(1.2);
	key('-');
	key('-');
	expect(fit?.zoom).toBe(0.8);
	key('Home');
	expect(fit).toEqual({});
	navigation.delete();
});

function displacedPositions(
	positions: readonly number[],
	offsets: readonly number[],
	amount: number
) {
	return new Float32BufferAttribute(
		positions.map((position, i) => {
			const axis = i % 3;
			return axis === 2 ? position : position + amount * offsets[Math.floor(i / 3) * 2 + axis];
		}),
		3
	);
}

function coefficientNormal(geometry: BufferGeometry, name: string, index: number, amount: number) {
	const base = geometry.getAttribute(name + 'Base');
	const delta = geometry.getAttribute(name + 'Delta');
	return new Vector3(
		base.getX(index) + amount * delta.getX(index),
		base.getY(index) + amount * delta.getY(index),
		base.getZ(index) + amount * delta.getZ(index) + amount * amount * delta.getW(index)
	).normalize();
}

function expectLineBufferCount(geometry: BufferGeometry) {
	const attributes = Object.values(geometry.attributes);
	const buffers = new Set(
		attributes.map((attribute) => ('data' in attribute ? attribute.data : attribute))
	);
	expect(buffers.size).toBeLessThanOrEqual(8);
	expect(buffers.size).toBe(4);
}

test.each([-1, 0.5, 1])(
	'warp coefficients match displaced fill and crease normals at %s',
	(amount) => {
		const content = createContent(strokeMaterials(), drawingPalette(), false);
		const warp = { fill: [0, 0, 0, 0.5, 0.75, 0.25, -0.5, 1.25], amount };
		const shape = {
			kind: 'mesh',
			positions: [0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, -1],
			indices: [0, 1, 2, 1, 0, 3]
		} as const;
		content.show([{ ...boxAt('fold', 0), shape, warp }]);
		content.update(appearance, false);
		const [part] = content.parts;
		const fill = required(part.fill, 'warped fill').mesh.geometry;
		const stroke = part.individual[0].line.geometry;
		const reference = new BufferGeometry()
			.setAttribute('position', displacedPositions(shape.positions, warp.fill, amount))
			.setIndex([...shape.indices])
			.toNonIndexed();
		reference.computeVertexNormals();
		const normals = reference.getAttribute('normal');
		for (let i = 0; i < normals.count; i++) {
			const expected = new Vector3().fromBufferAttribute(normals, i);
			expect(coefficientNormal(fill, 'warpNormal', i, amount).distanceTo(expected)).toBeCloseTo(
				0,
				6
			);
		}
		for (const [name, face] of [
			['warpFront', 0],
			['warpBack', 3]
		] as const) {
			const expected = new Vector3().fromBufferAttribute(normals, face);
			expect(coefficientNormal(stroke, name, 0, amount).distanceTo(expected)).toBeCloseTo(0, 6);
		}
		for (const { line } of part.individual) expectLineBufferCount(line.geometry);
		reference.dispose();
		content.delete();
	}
);

test('warped fill and stroke bounds match displaced vertices across signed amounts', () => {
	const random = Random.create({ seed: 175 });
	const sample = (min: number, max: number) => random.number({ min, max });
	const positions = Array.from({ length: 60 }, () => Math.fround(sample(-100, 100)));
	const offsets = Array.from({ length: 40 }, () => Math.fround(sample(-50, 50)));
	const shape = { kind: 'mesh', positions, indices: [0, 1, 2] } as const;
	const wall = {
		...boxAt('random-warp', 0),
		shape,
		strokeSegments: positions,
		warp: { fill: offsets, stroke: offsets, amount: 0 }
	};
	const { content } = contentOf();
	content.show([wall]);
	const [part] = content.parts;
	for (const { line } of part.individual) expectLineBufferCount(line.geometry);
	for (const amount of [
		-2,
		0,
		2,
		...Array.from({ length: 64 }, () => Math.fround(sample(-2, 2)))
	]) {
		content.style([{ ...wall, warp: { ...wall.warp, amount } }]);
		const expected = new Box3().setFromBufferAttribute(
			displacedPositions(positions, offsets, amount)
		);
		expect(part.bounds.equals(expected)).toBe(true);
		for (const { line } of part.individual) {
			expect(line.geometry.boundingBox?.equals(expected)).toBe(true);
		}
	}
	content.delete();
});

test('shared warp materials keep each object’s stroke color and warp amount', () => {
	const strokes = strokeMaterials();
	const content = createContent(strokes, drawingPalette(), true);
	const make = (id: string, color: `--${string}`): Drawable => ({
		id,
		color,
		finish: 'line',
		shape: {
			kind: 'mesh',
			positions: [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0],
			indices: [0, 1, 2, 0, 2, 3]
		},
		warp: { fill: [0, 0, 0, 0, 0, 0, 0, 0], amount: id === 'a' ? -1 : 0.5 },
		fillAlpha: 0.5,
		occlude: true
	});
	content.show([make('a', '--path'), make('b', '--water')]);
	const rose = new Color('#ff0066');
	const blue = new Color('#0066ff');
	content.update(
		(drawable) => ({
			...appearance(drawable),
			strokeColor: drawable.color === '--path' ? rose : blue
		}),
		false
	);
	const a = content.parts[0].individual[0];
	const b = content.parts[1].individual[0];
	expect(a.line.material).toBe(b.line.material);
	expect(a.ink.toArray()).toEqual([rose.r, rose.g, rose.b, 1]);
	expect(b.ink.toArray()).toEqual([blue.r, blue.g, blue.b, 1]);
	const veils = content.parts.map(({ fill }) => required(fill?.veil, 'warped depth pass'));
	expect(veils[0].material).toBe(veils[1].material);
	expect(veils.map(readPartWarp)).toEqual([-1, 0.5]);
	expect([a.line, b.line].map(readPartWarp)).toEqual([-1, 0.5]);
	for (const part of content.parts)
		for (const { line } of part.individual) expectLineBufferCount(line.geometry);
	content.delete();
});

test('reuses the released fill and stroke ranges and compacts fragmented capacity', () => {
	const { content } = contentOf();
	const parts = [2, 4, 6, 8, 10].map((x) => ({ ...boxAt('box-' + x, x), creaseAngleRad: 0.5 }));
	const publish = (next: Drawable[]) => {
		content.show(next);
		content.update(appearance, false);
	};
	publish(parts);
	const tile = required(content.parts[0].chunk, 'edit tile').group;
	const mesh = required(
		tile.children.find(
			(item): item is Mesh => item instanceof Mesh && !(item instanceof LineSegments2)
		),
		'opaque mesh'
	);
	const line = required(
		tile.children.find((item) => item instanceof LineSegments2),
		'crease line'
	);
	const fill = mesh.geometry;
	const stroke = line.geometry;
	const owners = stroke.getAttribute('aPartIndex');
	const vertices = fill.getAttribute('position');
	if ('data' in vertices) throw new Error('Expected noninterleaved fill positions');
	const firstPart = [...vertices.array.slice(0, 24)];
	const index = required(fill.index, 'index');
	publish([parts[0], ...parts.slice(2)]);
	expect(mesh.geometry).toBe(fill);
	expect(line.geometry).toBe(stroke);
	expect([...index.array.slice(36, 72)]).toEqual(new Array<number>(36).fill(0));
	expect([...owners.array.slice(12, 24)]).toEqual(new Array<number>(12).fill(0));
	const replacement = { ...parts[1], shape: boxAt('replacement', 5).shape };
	publish([parts[0], replacement, ...parts.slice(2)]);
	expect(mesh.geometry).toBe(fill);
	expect(line.geometry).toBe(stroke);
	expect([...vertices.array.slice(0, 24)]).toEqual(firstPart);
	expect(vertices.updateRanges).toEqual([{ start: 24, count: 24 }]);
	expect(segmentData(stroke).updateRanges).toEqual([{ start: 72, count: 72 }]);
	expect(index.array.slice(36, 72).every((value) => value > 0)).toBe(true);

	const a = shapeArrays(parts[1].shape);
	const b = shapeArrays(parts[3].shape);
	const combined: Drawable = {
		...parts[1],
		shape: {
			kind: 'mesh',
			positions: [...a.positions, ...b.positions],
			indices: [...a.indices, ...b.indices.map((idx) => idx + a.positions.length / 3)]
		}
	};
	publish([parts[0], combined, parts[2], parts[4]]);
	expect(mesh.geometry).not.toBe(fill);
	expect(line.geometry).not.toBe(stroke);
	expect(mesh.geometry.getAttribute('position').count).toBe(vertices.count);
	expect(mesh.geometry.drawRange.count).toBe(180);
	expect(line.geometry.instanceCount).toBe(60);
	expect([...mesh.geometry.getAttribute('position').array.slice(0, 24)]).toEqual(firstPart);
	content.delete();
});

test('submits one back-to-front alpha stream and a filtered depth veil across tiles', () => {
	const { content } = contentOf();
	const far = { ...boxAt('far', 20), fillAlpha: 0.5, occlude: true };
	const near = { ...boxAt('near', 220), fillAlpha: 0.5 };
	content.show([near, far]);
	content.update(appearance, false);
	const arena = required(content.parts[0].fillChunk, 'alpha arena').group;
	const fills = arena.children.filter((part): part is Mesh => part instanceof Mesh && part.visible);
	expect(fills).toHaveLength(2);
	const body = required(
		fills.find(({ material }) => !Array.isArray(material) && material.transparent),
		'alpha stream'
	);
	const veil = required(
		fills.find(({ material }) => !Array.isArray(material) && !material.colorWrite),
		'depth stream'
	);
	const camera = new OrthographicCamera(-500, 500, 500, -500, 0.1, 1000);
	camera.position.set(400, 0, 30);
	camera.lookAt(50, 0, 0);
	camera.updateMatrixWorld();
	const beforeRender = body.onBeforeRender as (...args: unknown[]) => void;
	beforeRender(null, null, camera);
	const indices = required(body.geometry.index, 'alpha indices');
	const veilIndices = required(veil.geometry.index, 'veil indices');
	const rows = body.geometry.getAttribute('aPartIndex').array;
	expect(body.geometry.drawRange.count).toBe(72);
	expect(veil.geometry.drawRange.count).toBe(36);
	expect(rows[indices.array[0]]).toBe(content.parts[1].row);
	expect(rows[veilIndices.array[0]]).toBe(content.parts[1].row);
	camera.position.x = -400;
	camera.lookAt(100, 0, 0);
	camera.updateMatrixWorld();
	beforeRender(null, null, camera);
	expect(rows[indices.array[0]]).toBe(content.parts[0].row);
	indices.clearUpdateRanges();
	camera.position.x -= 5;
	camera.updateMatrixWorld();
	beforeRender(null, null, camera);
	expect(indices.updateRanges).toHaveLength(0);

	const separate = { ...boxAt('styled-separately', 100), finish: 'terrain' } as const;
	content.show([near, far, separate]);
	content.update(
		(part) => ({ ...appearance(part), ...(part === separate && { opacity: 0.5 }) }),
		false
	);
	expect(body.visible).toBe(false);
	const individual = arena.children.filter(
		(part): part is Mesh => part instanceof Mesh && part.visible && part.material.transparent
	);
	expect(individual).toHaveLength(2);
	expect(individual.every(({ geometry }) => geometry.drawRange.count === 36)).toBe(true);

	content.delete();
});

test('releases translucent-only arena attributes on compaction and deletion', () => {
	const { content } = contentOf();
	const parts = [2, 4, 6, 8].map((x) => ({
		...boxAt('box-' + x, x),
		fillAlpha: 0.5,
		occlude: true
	}));
	const publish = (next: Drawable[]) => {
		content.show(next);
		content.update(appearance, false);
	};
	const watchAttributes = () => {
		const arena = required(content.parts[0].fillChunk, 'alpha arena').group;
		const opaque = arena.children[0] as Mesh;
		expect(opaque.visible).toBe(false);
		const stream = required(
			arena.children.find(
				(part): part is Mesh => part instanceof Mesh && part.visible && part.material.transparent
			),
			'alpha stream'
		);
		const disposed: string[] = [];
		for (const name of ['position', 'normal', 'aPartIndex']) {
			const attribute = stream.geometry.getAttribute(name);
			expect(attribute).toBe(opaque.geometry.getAttribute(name));
			if ('data' in attribute) throw new Error('Expected noninterleaved fill attributes');
			attribute.addEventListener('dispose', () => disposed.push(name));
		}
		return { disposed, capacity: required(opaque.geometry.index, 'source index').count };
	};

	publish(parts);
	const original = watchAttributes();
	const left = shapeArrays(parts[1].shape);
	const right = shapeArrays(parts[3].shape);
	const combined: Drawable = {
		...parts[1],
		shape: {
			kind: 'mesh',
			positions: [...left.positions, ...right.positions],
			indices: [...left.indices, ...right.indices.map((index) => index + left.positions.length / 3)]
		}
	};
	publish([parts[0], combined, parts[2]]);
	expect(original.disposed).toEqual(['position', 'normal', 'aPartIndex']);
	const compacted = watchAttributes();
	expect(compacted.capacity).toBe(original.capacity);
	publish([]);
	expect(compacted.disposed).toEqual(['position', 'normal', 'aPartIndex']);
});

test('bounds pending source index uploads during translucent-only edits', () => {
	const { content } = contentOf();
	const parts = [2, 4].map((x) => ({ ...boxAt('box-' + x, x), fillAlpha: 0.5 }));
	const publish = (next: Drawable[]) => {
		content.show(next);
		content.update(appearance, false);
	};
	publish(parts);
	const arena = required(content.parts[0].fillChunk, 'alpha arena').group;
	const opaque = arena.children[0] as Mesh;
	const index = required(opaque.geometry.index, 'source index');
	for (let cycle = 0; cycle < 50; cycle++) {
		publish(parts.slice(0, 1));
		publish(parts);
		expect(opaque.visible).toBe(false);
		expect(opaque.geometry.index).toBe(index);
		expect(index.updateRanges.length).toBeLessThanOrEqual(1);
	}
	expect(index.updateRanges).toEqual([{ start: 36, count: 36 }]);
	content.delete();
});

test('preserves the first translucent tie order when the stream falls back to meshes', () => {
	const { content } = contentOf();
	const a = { ...boxAt('a', 4), opacity: '--alpha-hull' } as const;
	const b = { ...boxAt('b', 4), opacity: '--alpha-hull' } as const;
	const alphaA = { ...a, fillAlpha: 0.5 };
	const alphaB = { ...b, fillAlpha: 0.5 };
	content.show([a, b]);
	content.update(appearance, false);
	content.style([a, alphaB]);
	content.update(appearance, false);
	content.style([alphaA, alphaB]);
	content.update(appearance, false);

	const arena = required(content.parts[0].fillChunk, 'alpha arena').group;
	const alpha = () =>
		arena.children.filter(
			(part): part is Mesh => part instanceof Mesh && part.visible && part.material.transparent
		);
	const [body] = alpha();
	const camera = new OrthographicCamera(-50, 50, 50, -50, 0.1, 100);
	camera.position.set(0, 0, 30);
	camera.updateMatrixWorld();
	(body.onBeforeRender as (...args: unknown[]) => void)(null, null, camera);
	const firstRow = ({ geometry }: Mesh, offset: number) => {
		const index = required(geometry.index, 'alpha index');
		return geometry.getAttribute('aPartIndex').array[
			index.array[geometry.drawRange.start + offset]
		];
	};
	const streamOrder = [firstRow(body, 0), firstRow(body, 36)];
	expect(streamOrder).toEqual([content.parts[1].row, content.parts[0].row]);

	const third = { ...boxAt('third', 4), finish: 'terrain', fillAlpha: 0.5 } as const;
	content.show([alphaA, alphaB, third]);
	content.update(appearance, false);
	expect(body.visible).toBe(false);
	const entries = alpha().map((object) => ({
		object,
		id: object.id,
		groupOrder: 0,
		renderOrder: object.renderOrder,
		z: 0
	}));
	expect(entries.sort(sortTranslucent).map(({ object }) => firstRow(object, 0))).toEqual(
		streamOrder
	);
	content.delete();
});

test('coalesced color restyle on B before A and B turn translucent keeps A before B', () => {
	const { content } = contentOf();
	const a = { ...boxAt('a', 4), opacity: '--alpha-hull' } as const;
	const b = { ...boxAt('b', 4), opacity: '--alpha-hull' } as const;
	content.show([a, b]);
	content.update(appearance, false);
	// Restyle B alone while still opaque, then make both translucent in the same update frame.
	content.style([a, { ...b, color: '--accent' }]);
	content.style([
		{ ...a, fillAlpha: 0.5 },
		{ ...b, color: '--accent', fillAlpha: 0.5 }
	]);
	content.update(appearance, false);
	const arena = required(content.parts[0].fillChunk, 'alpha arena').group;
	const [body] = arena.children.filter(
		(part): part is Mesh => part instanceof Mesh && part.visible && part.material.transparent
	);
	const camera = new OrthographicCamera(-50, 50, 50, -50, 0.1, 100);
	camera.position.set(0, 0, 30);
	camera.updateMatrixWorld();
	(body.onBeforeRender as (...args: unknown[]) => void)(null, null, camera);
	const index = required(body.geometry.index, 'alpha index');
	const rows = [0, 36].map(
		(offset) => body.geometry.getAttribute('aPartIndex').array[index.array[offset]]
	);
	expect(rows).toEqual([content.parts[0].row, content.parts[1].row]);
	content.delete();
});

test('authored alpha and ordinary fills in separate chunks share their equal-depth tie order', () => {
	const { content } = contentOf();
	const boundary = defaults.chunkSizeM;
	const authored = { ...boxAt('authored', boundary), fillAlpha: 0.5 };
	const ordinary1 = boxAt('ordinary1', boundary - 0.5);
	const ordinary2 = boxAt('ordinary2', boundary + 0.5);
	content.show([authored, ordinary1, ordinary2]);
	content.update(appearance, false);
	const [global, left, right] = content.parts;
	const chunks = [
		required(global.fillChunk, 'authored alpha chunk'),
		required(left.chunk, 'left chunk'),
		required(right.chunk, 'right chunk')
	];
	expect(new Set(chunks).size).toBe(3);
	const visible = () =>
		chunks.flatMap(({ group }) =>
			group.children.filter(
				(object): object is Mesh =>
					object instanceof Mesh &&
					object.visible &&
					object.material.transparent &&
					object.renderOrder === 0
			)
		);
	const [stream] = visible();
	expect(stream).toBeDefined();
	for (const fillAlpha of [0.5, 1, 0.5]) {
		content.style([authored, { ...ordinary1, fillAlpha }, { ...ordinary2, fillAlpha }]);
		content.update(appearance, false);
		if (fillAlpha === 1) {
			expect(visible()).toEqual([stream]);
			continue;
		}
		expect(stream.visible).toBe(false);
		const byRow = new Map(content.parts.map(({ row, drawable }) => [row, drawable.id]));
		const ids = visible()
			.map((object) => ({
				object,
				id: object.id,
				groupOrder: 0,
				renderOrder: object.renderOrder,
				z: 0
			}))
			.sort(sortTranslucent)
			.map(({ object: { geometry } }) => {
				const index = required(geometry.index, 'fill index').getX(geometry.drawRange.start);
				return byRow.get(geometry.getAttribute('aPartIndex').getX(index));
			});
		expect(ids).toEqual(['authored', 'ordinary1', 'ordinary2']);
	}
	content.delete();
});

test('reprojects a shallow-frozen box after its mutable center moves', () => {
	const { content } = contentOf();
	const regular = boxAt('mutable', 2);
	const center: [number, number, number] = [2, 0, 2];
	const box: Drawable = {
		...regular,
		shape: Object.freeze({ kind: 'box', center, size: [2, 2, 4] as const, rotation: 0 })
	};
	content.show([box]);
	content.update(appearance, true);
	content.show([]);
	content.update(appearance, true);
	center[0] = 22;
	content.show([box]);
	content.update(appearance, true);
	const part = content.parts[0];
	const positions = required(part.arrays, 'projected box').positions;
	expect(Math.min(...positions.filter((_, i) => i % 3 === 0))).toBe(21);
	expect(Math.max(...positions.filter((_, i) => i % 3 === 0))).toBe(23);
	expect(content.bounds.min[0]).toBe(21);
	expect(content.bounds.max[0]).toBe(23);
	content.delete();
});

test('standalone terrain and warped fills keep rendered and clipping bounds under planar previews', () => {
	const { content } = contentOf();
	const terrain = { ...boxAt('floor', 2), finish: 'terrain' } as const;
	const warped = {
		...boxAt('warped', 2),
		warp: { amount: 0, fill: [] as number[] }
	};
	// A zero warp field still selects the separate fill path. Use the actual vertex count.
	const { positions } = shapeArrays(warped.shape);
	warped.warp.fill = Array.from({ length: (positions.length / 3) * 2 }, () => 0);
	content.show([terrain, warped]);
	content.update(appearance, true);
	const bounds = content.clippingBounds;
	const originalHit = content.hit([2, 0, 0], [0, 0, -1]);
	const vertical = readPartTransform(
		Object.assign([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 3, 0, 100, 0, 4, 1], { planar: true } as const)
	);
	content.style([
		{ ...terrain, vertical },
		{ ...warped, vertical }
	]);
	content.update(appearance, true);
	expect(content.clippingBounds).toEqual(bounds);
	expect(content.hit([2, 0, 0], [0, 0, -1])).toEqual(originalHit);
	expect(content.hit([102, 0, 0], [0, 0, -1])).toBeUndefined();
	for (const { fill } of content.parts) {
		expect(fill?.mesh.position.toArray()).toEqual([0, 0, 0]);
		expect(fill?.mesh.scale.toArray()).toEqual([1, 1, 1]);
	}
	content.delete();
});
