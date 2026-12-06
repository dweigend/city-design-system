import { expect, spyOn, test } from 'bun:test';
import {
	BufferGeometry,
	Float32BufferAttribute,
	Group,
	Mesh,
	MeshBasicMaterial,
	type OrthographicCamera,
	type Scene
} from 'three/webgpu';
import { createStreamPlayback } from '../../core/stream-playback';
import type { Drawable } from '../surface';
import { Stage, stageNavigation, type ViewFit } from './index';
import { fitCamera, groundAt } from './camera';
import { rayHit } from './content';
import * as stageRenderer from './renderer';

async function withHeadlessStage(
	run: (
		stage: Awaited<ReturnType<typeof Stage.create>>,
		canvas: HTMLCanvasElement,
		draw: () => void,
		readPending: () => number
	) => void,
	render: (scene: Scene, camera: OrthographicCamera) => void = () => {}
) {
	const open = spyOn(stageRenderer, 'openRenderer').mockResolvedValue({
		renderer: { render, info: { render: { drawCalls: 0 } }, setDrawingBufferSize() {} },
		hardware: false,
		adapterName: 'Headless test',
		stop() {},
		async delete() {}
	} as unknown as Awaited<ReturnType<typeof stageRenderer.openRenderer>>);
	let pending: FrameRequestCallback | undefined;
	const host = {
		requestAnimationFrame: (callback: FrameRequestCallback) => {
			pending = callback;
			return 1;
		},
		cancelAnimationFrame() {},
		MutationObserver: class {
			observe() {}
			disconnect() {}
		},
		devicePixelRatio: 1,
		getComputedStyle: () => ({ getPropertyValue: () => '1' })
	};
	const descriptors = Object.getOwnPropertyDescriptors(globalThis);
	for (const [key, value] of Object.entries(host))
		Object.defineProperty(globalThis, key, { value, configurable: true });
	const canvas = Object.assign(new EventTarget(), {
		dataset: {},
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
		ownerDocument: {
			documentElement: { dataset: {} },
			createElement: () => ({
				getContext: () => ({
					clearRect() {},
					fillRect() {},
					getImageData: () => ({ data: [0, 0, 0] })
				})
			})
		}
	}) as unknown as HTMLCanvasElement;
	let stage: Awaited<ReturnType<typeof Stage.create>> | undefined;
	try {
		stage = await Stage.create({ canvas, landscape: true });
		stage.resize(1000, 1000);
		run(
			stage,
			canvas,
			() => {
				if (!pending) throw new Error('No scheduled frame');
				const callback = pending;
				pending = undefined;
				callback(0);
			},
			() => Number(pending !== undefined)
		);
	} finally {
		await stage?.delete();
		for (const key of Object.keys(host)) {
			const original = descriptors[key];
			if (original) Object.defineProperty(globalThis, key, original);
			else Reflect.deleteProperty(globalThis, key);
		}
		open.mockRestore();
	}
}

test.each(['mesh', 'parent'] as const)('picks terrain scaled by its %s', (host) => {
	const positions = [-5, -5, 100, 5, -5, 100, 5, 5, 100, -5, 5, 100];
	const geometry = new BufferGeometry()
		.setAttribute('position', new Float32BufferAttribute(positions, 3))
		.setIndex([0, 1, 2, 0, 2, 3]);
	const material = new MeshBasicMaterial();
	const terrain = new Mesh(geometry, material);
	const group = new Group();
	const scaled = host === 'parent' ? group : terrain;
	scaled.scale.z = 10;
	group.add(terrain);
	try {
		expect(rayHit([terrain], [0, 0, 0], [0, 0, -1])).toEqual([0, 0, 1000]);
	} finally {
		geometry.dispose();
		material.dispose();
	}
});

test.each([
	[false, false],
	[true, false],
	[true, true]
])(
	'keeps a 100 m terrain anchor at the cursor through exaggeration (warp %s, field %s)',
	async (warp, displaced) => {
		await withHeadlessStage((stage, canvas, draw) => {
			const initial: ViewFit = { width: 1600, elevation: Math.PI / 4 };
			const raster = (height: number) =>
				new Float32Array([height, 0, 0, 0, height, 0, 0, 0, height, 0, 0, 0, height, 0, 0, 0]);
			const field = displaced
				? {
						columns: 2,
						rows: 2,
						width: 4000,
						depth: 4000,
						samples: raster(100),
						displacement: { epoch: raster(120) }
					}
				: undefined;
			const terrain: Drawable = {
				id: 'zoom-ground',
				color: '--paper',
				finish: 'terrain',
				terrainField: field,
				shape: {
					kind: 'mesh',
					positions: [-2000, -2000, 100, 2000, -2000, 100, 2000, 2000, 100, -2000, 2000, 100],
					indices: [0, 1, 2, 0, 2, 3]
				},
				...(warp ? { warp: { fill: [20, 10, 20, 10, 20, 10, 20, 10], amount: 0 } } : {})
			};
			const offset = [0, 100] as const;
			stage.setFit(initial);
			stage.show([terrain], ({ width }) => {
				const wide = width >= 2000;
				return [
					{
						...terrain,
						vertical: { pivot: 0, scale: wide ? 3.61 : 1.69 },
						terrainField: field && {
							...field,
							displacement: { ...field.displacement, blend: wide ? 0.5 : 0 }
						},
						warp: terrain.warp && { ...terrain.warp, amount: wide ? 1 : 0 }
					}
				];
			});
			draw();
			const ground = stage.pickGround(offset);
			if (!ground) throw new Error('Expected a displayed terrain hit');
			expect(ground[2]).toBeCloseTo(169);
			const navigation = stageNavigation(
				canvas,
				() => stage.readViewport().metersPerPixel,
				(next) => stage.setFit({ ...initial, ...next }),
				(next) => stage.readFrame({ ...initial, ...next })
			);
			try {
				canvas.dispatchEvent(
					Object.assign(new Event('wheel', { cancelable: true }), {
						clientX: 500,
						clientY: 600,
						deltaMode: 0,
						deltaY: -Math.log(1600 / 2600) / 0.0017
					})
				);
				draw();
				expect(stage.readViewport().width).toBeCloseTo(2600);
				const after = stage.pickGround(offset);
				if (!after) throw new Error('Expected a displayed terrain hit after zooming');
				expect(after[0]).toBeCloseTo(ground[0] + (warp ? 20 : 0));
				expect(after[1]).toBeCloseTo(ground[1] + (warp ? 10 : 0));
				expect(after[2]).toBeCloseTo(displaced ? 397.1 : 361);
			} finally {
				navigation.delete();
			}
		});
	}
);

test('zoom reads the submitted ground after a field edit or removal is queued', async () => {
	await withHeadlessStage((stage, _canvas, draw) => {
		const raster = (height: number) =>
			Float32Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? height : 0));
		const field = {
			columns: 2,
			rows: 2,
			width: 4000,
			depth: 4000,
			samples: raster(50),
			displacement: { epoch: raster(100), blend: 0.5 }
		};
		const terrain: Drawable = {
			id: 'queued-ground',
			color: '--paper',
			finish: 'terrain',
			terrainField: field,
			shape: {
				kind: 'mesh',
				positions: [-2000, -2000, 0, 2000, -2000, 0, 2000, 2000, 0, -2000, 2000, 0],
				indices: [0, 1, 2, 0, 2, 3]
			},
			vertical: { pivot: 0, scale: 2 }
		};
		const fit: ViewFit = {
			width: 1600,
			elevation: Math.PI / 4,
			focus: {
				min: [-2000, -2000, 0],
				max: [2000, 2000, 0]
			}
		};
		const offset = [0, 100] as const;
		stage.setFit(fit);
		stage.show([terrain]);
		draw();
		const checkGround = (height: number) => {
			const ray = stage.readRay(offset);
			const picked = stage.pickGround(offset);
			const current = stage.readFrame(fit);
			const next = stage.readFrame({ ...fit, width: 2600 });
			if (!ray || !picked) throw new Error('Expected to pick the submitted terrain');
			const anchor = current.displayed?.locateGround?.(ray.origin, ray.direction);
			expect(anchor?.position[2]).toBeCloseTo(height / 2);
			expect(picked[2]).toBeCloseTo(height);
			groundAt(current, offset, next).forEach((value, i) => expect(value).toBeCloseTo(picked[i]));
		};
		checkGround(150);
		stage.show([{ ...terrain, terrainField: { ...field, samples: raster(100) } }]);
		checkGround(150);
		draw();
		checkGround(200);
		stage.show([]);
		checkGround(200);
		draw();
		expect(stage.pickGround(offset)).toBeUndefined();
	});
});

test.each(['fill', 'stroke'] as const)(
	'clips the 5 km presentation warp on the first draw of a %s',
	async (component) => {
		const wall = {
			id: 'warp-bounds',
			color: '--paper',
			finish: 'matte',
			shape: { kind: 'mesh', positions: [0, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 1, 2] },
			strokeSegments: [0, 0, 0, 0, 1, 0],
			warp: {
				fill: component === 'fill' ? [5000, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0],
				stroke: component === 'stroke' ? [5000, 0, 5000, 0] : [0, 0, 0, 0],
				amount: 0
			}
		} satisfies Drawable;
		const bounds = { min: [0, 0, 0], max: [0, 1, 1] } as const;
		const clipping = { min: bounds.min, max: [5000, 1, 1] } as const;
		const expected = fitCamera('iso', bounds, 1, true, undefined, clipping).far;
		let far: number | undefined;
		await withHeadlessStage(
			(stage, _canvas, draw) => {
				stage.show([wall], () => [{ ...wall, warp: { ...wall.warp, amount: 1 } }]);
				draw();
				expect(far).toBeCloseTo(expected);
			},
			(_scene, camera) => (far = camera.far)
		);
	}
);

test('zoom and orbit retain fill and stroke buffers through taper and vertical scaling', async () => {
	const wall = {
		id: 'warped-wall',
		color: '--paper',
		finish: 'matte',
		shape: { kind: 'mesh', positions: [0, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 1, 2] },
		strokeSegments: [0, 0, 0, 0, 0, 10],
		warp: { fill: [0, 0, 0, 0, 8, 2], stroke: [0, 0, 8, 2], amount: 0 }
	} satisfies Drawable;
	const { warp, ...base } = wall;
	const packed = { ...base, id: 'packed-wall' };
	const frames: Map<BufferGeometry, { values: ArrayLike<number>; version: number }[]>[] = [];
	await withHeadlessStage(
		(stage, _canvas, draw) => {
			stage.setFit({ width: 1000 });
			stage.show([wall, packed], ({ width }) => {
				const amount = width > 2000 ? 1 : 0;
				const vertical = { pivot: 0, scale: 1 + amount };
				return [
					{ ...wall, warp: { ...warp, amount }, vertical },
					{ ...packed, vertical }
				];
			});
			draw();
			const builds = stage.read().geometryBuildCount;
			stage.setFit({ width: 4000 });
			draw();
			stage.setFit({ width: 4000, bearing: Math.PI / 3 });
			draw();
			expect(stage.read().geometryBuildCount).toBe(builds);
			expect(frames[0].size).toBeGreaterThan(3);
			for (const frame of frames.slice(1)) {
				expect([...frame.keys()]).toEqual([...frames[0].keys()]);
				for (const [geometry, attributes] of frames[0])
					expect(frame.get(geometry)).toEqual(attributes);
			}
		},
		(scene) => {
			const frame: (typeof frames)[number] = new Map();
			scene.traverse((object) => {
				if (!(object instanceof Mesh)) return;
				const geometry: BufferGeometry = object.geometry;
				frame.set(
					geometry,
					Object.values(geometry.attributes).map((attribute) => ({
						values: attribute.array.slice(),
						version: 'data' in attribute ? attribute.data.version : attribute.version
					}))
				);
			});
			frames.push(frame);
		}
	);
});

test('keeps a 100 m terrain anchor under the cursor across two wheel events before one draw', async () => {
	await withHeadlessStage((stage, canvas, draw) => {
		const initial: ViewFit = { width: 1600, elevation: Math.PI / 4 };
		const terrain: Drawable = {
			id: 'rapid-zoom-ground',
			color: '--paper',
			finish: 'terrain',
			shape: {
				kind: 'mesh',
				positions: [-4000, -4000, 100, 4000, -4000, 100, 4000, 4000, 100, -4000, 4000, 100],
				indices: [0, 1, 2, 0, 2, 3]
			}
		};
		const offset = [0, 100] as const;
		stage.setFit(initial);
		stage.show([terrain], ({ width }) => [
			{
				...terrain,
				vertical: { pivot: 0, scale: width >= 2500 ? 4.2 : width >= 2000 ? 3.61 : 1.69 }
			}
		]);
		draw();
		const ground = stage.pickGround(offset);
		if (!ground) throw new Error('Expected a displayed terrain hit');
		const navigation = stageNavigation(
			canvas,
			() => stage.readViewport().metersPerPixel,
			(next) => stage.setFit({ ...initial, ...next }),
			(next) => stage.readFrame({ ...initial, ...next })
		);
		try {
			const wheel = (ratio: number) =>
				canvas.dispatchEvent(
					Object.assign(new Event('wheel', { cancelable: true }), {
						clientX: 500,
						clientY: 600,
						deltaMode: 0,
						deltaY: -Math.log(ratio) / 0.0017
					})
				);
			wheel(1600 / 2200);
			wheel(2200 / 2800);
			draw();
			expect(stage.readViewport().width).toBeCloseTo(2800);
			const after = stage.pickGround(offset);
			if (!after) throw new Error('Expected a displayed terrain hit after rapid zoom');
			expect(after[0]).toBeCloseTo(ground[0]);
			expect(after[1]).toBeCloseTo(ground[1]);
			expect(after[2]).toBeCloseTo(420);
		} finally {
			navigation.delete();
		}
	});
});

test('clips a stroke-only 5 km presentation warp on the first draw', async () => {
	const line = {
		id: 'stroke-only-warp',
		color: '--paper',
		finish: 'matte',
		shape: { kind: 'mesh', positions: [], indices: [] },
		strokeSegments: [0, 0, 0, 0, 1, 0],
		warp: { fill: [], stroke: [0, 0, 5000, 0], amount: 0 }
	} satisfies Drawable;
	const bounds = { min: [0, 0, 0], max: [0, 0, 0] } as const;
	const clipping = { min: [0, 0, 0], max: [5000, 1, 0] } as const;
	const expected = fitCamera('iso', bounds, 1, true, undefined, clipping).far;
	let far: number | undefined;
	await withHeadlessStage(
		(stage, _canvas, draw) => {
			stage.show([line], () => [{ ...line, warp: { ...line.warp, amount: 1 } }]);
			draw();
			expect(far).toBeCloseTo(expected);
		},
		(_scene, camera) => (far = camera.far)
	);
});

test('streamed playback re-arms Stage work after a batch and leaves no pending frame request', async () => {
	await withHeadlessStage((stage, _canvas, draw, readPending) => {
		const playback = createStreamPlayback(0.25);
		const arm = () =>
			stage.setWork(playback.read().needsFrame ? () => playback.advance(0.25) : undefined);
		draw(); // Initial resize.
		playback.play();
		playback.setAvailable(2);
		arm();
		draw();
		expect(playback.read()).toMatchObject({ index: 1, playing: true, needsFrame: false });
		expect(readPending()).toBe(0);

		// The next worker message arrives after a period with no frame scheduled.
		playback.setAvailable(4, true);
		arm();
		expect(readPending()).toBe(1);
		draw();
		draw();
		expect(playback.read()).toMatchObject({ index: 3, ended: true, playing: false });
		expect(readPending()).toBe(0);
	});
});
