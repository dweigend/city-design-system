import type { OrthographicCamera, Scene } from 'three/webgpu';
import { required } from '../../core/invariant';
import type { ViewFit } from './index';
import { createStage, type StageGpu } from './lifecycle';

type HeadlessOptions = {
	size?: readonly [number, number];
	fit?: ViewFit;
	flushOnShow?: boolean;
	render?: (scene: Scene, camera: OrthographicCamera) => void;
};

type HeadlessStage = {
	stage: Awaited<ReturnType<typeof createStage>>;
	canvas: HTMLCanvasElement;
	draw: () => void;
	readPending: () => number;
	readStyleReads: () => number;
	setScheme: (scheme: string) => void;
};

export async function withHeadlessStage(
	run: (fixture: HeadlessStage) => void | Promise<void>,
	{
		size = /* Exact arithmetic: square CSS viewport for the wheel fixtures. */ [1000, 1000],
		render = () => {},
		...options
	}: HeadlessOptions = {}
) {
	const pending = new Map<number, FrameRequestCallback>();
	let nextId = 1;
	let styleReads = 0;
	let schemeChanged: (() => void) | undefined;
	const host = {
		requestAnimationFrame(callback: FrameRequestCallback) {
			const id = nextId++;
			pending.set(id, callback);
			return id;
		},
		cancelAnimationFrame: (id: number) => pending.delete(id),
		MutationObserver: class {
			constructor(private readonly changed: () => void) {}
			observe(_target: Node, { attributeFilter }: MutationObserverInit) {
				if (attributeFilter?.includes('data-scheme')) schemeChanged = this.changed;
			}
			disconnect() {
				schemeChanged = undefined;
			}
		},
		devicePixelRatio: /* Exact arithmetic: one device pixel per CSS pixel. */ 1,
		getComputedStyle: () => ({
			getPropertyValue(name: string) {
				styleReads++;
				return name === '--alpha-hull' ? '0.3' : '#ffffff';
			}
		})
	};
	const canvas = Object.assign(new EventTarget(), {
		dataset: {},
		getBoundingClientRect: () => ({
			left: /* Exact arithmetic: viewport origin on X. */ 0,
			top: /* Exact arithmetic: viewport origin on Y. */ 0,
			width: size[0],
			height: size[1]
		}),
		ownerDocument: {
			documentElement: { dataset: { theme: 'light' } },
			createElement: () => ({
				getContext: () => ({
					clearRect() {},
					fillRect() {},
					getImageData: () => ({
						data: /* Exact arithmetic: opaque white as RGBA bytes. */ [255, 255, 255, 255]
					})
				})
			})
		}
	}) as unknown as HTMLCanvasElement;
	const gpu: StageGpu = {
		renderer: {
			render,
			info: {
				render: { drawCalls: /* Exact arithmetic: one draw call reported by the fake. */ 1 }
			} as StageGpu['renderer']['info'],
			setDrawingBufferSize() {}
		},
		hardware: false,
		adapterName: 'Headless test',
		stop() {},
		async delete() {}
	};
	const descriptors = Object.getOwnPropertyDescriptors(globalThis);
	let stage: HeadlessStage['stage'] | undefined;
	try {
		for (const [key, value] of Object.entries(host))
			Object.defineProperty(globalThis, key, { value, configurable: true });

		stage = await createStage({ ...options, canvas, landscape: true }, () => Promise.resolve(gpu));
		stage.resize(...size);
		await run({
			stage,
			canvas,
			draw() {
				const [id, callback] = required(pending.entries().next().value, 'queued frame');
				pending.delete(id);
				callback(/* Exact arithmetic: fixed frame timestamp in tests. */ 0);
			},
			readPending: () => pending.size,
			readStyleReads: () => styleReads,
			setScheme(scheme) {
				canvas.ownerDocument.documentElement.dataset.scheme = scheme;
				schemeChanged?.();
			}
		});
	} finally {
		try {
			await stage?.delete();
		} finally {
			for (const key of Object.keys(host)) {
				const original = descriptors[key];
				if (original) Object.defineProperty(globalThis, key, original);
				else Reflect.deleteProperty(globalThis, key);
			}
		}
	}
}
