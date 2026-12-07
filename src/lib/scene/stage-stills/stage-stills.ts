import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { createSubscriber } from 'svelte/reactivity';
import { defaults } from '../../../config/stage-stills';
import {
	createStageSlot,
	type Display,
	type Presentation,
	type View,
	type ViewFit
} from '../stage';
import type { Drawable } from '../surface';
import { createStillQueue } from './queue';

/** The stage props of one still: its geometry, camera and description. */
export type StillScene = Readonly<{
	drawables: readonly Drawable[];
	view: View;
	display: Display;
	label: string;
	fit?: ViewFit;
	presentation?: Presentation;
}>;

type Shown = Readonly<{ id: string; scene: StillScene }>;
type Registry<Value> = Partial<Record<string, Value>>;
/** The size of a frame when its still was taken, in CSS pixels. */
type Taken = Readonly<{ width: number; aspect: number }>;

/** Copies the rendered frame into a still and reports whether its center holds an image. */
function copyFrame(source: HTMLCanvasElement, still: HTMLCanvasElement) {
	still.width = source.width;
	still.height = source.height;
	const context = still.getContext('2d');
	if (!context) return false;
	const origin = /* Exact arithmetic: the copy starts at the image origin. */ 0;
	context.drawImage(source, origin, origin);
	const pixel = /* Exact arithmetic: one sampled pixel, whose last channel is alpha. */ 1;
	const rgba = context.getImageData(source.width / 2, source.height / 2, pixel, pixel).data;
	return rgba[rgba.length - pixel] !== /* Exact arithmetic: fully transparent. */ 0;
}

function isSameAspect(aspect: number, other: number) {
	return Math.abs(aspect - other) <= other * defaults.stillsAspectTolerance;
}

function readAspect(frame: HTMLElement) {
	return frame.clientHeight ? frame.clientWidth / frame.clientHeight : undefined;
}

/** A frame rendered before the stage took the size of its row has another aspect. */
function hasFrameAspect(source: HTMLCanvasElement, frame: HTMLElement) {
	const aspect = readAspect(frame);
	return aspect !== undefined && isSameAspect(source.width / source.height, aspect);
}

/** A still no longer fits its frame once the frame clearly outgrew it or changed its aspect. */
function isOutdated(frame: HTMLElement, taken: Taken) {
	const aspect = readAspect(frame);
	if (!aspect) return false;
	const grown = frame.clientWidth > taken.width + taken.width * defaults.stillsGrowthTolerance;
	return grown || !isSameAspect(aspect, taken.aspect);
}

/** Lets one stage serve the stills named by `ids`. Stills are captured in that order while
 * they are within reach, and at most one of them holds the live stage. The controller uses the
 * one mounted StageView and creates no renderer, camera or frame loop. Its readings are
 * reactive in Svelte and plain values elsewhere. */
export function createStageStills(ids: readonly string[]) {
	const queue = createStillQueue(ids, defaults.stillsCaptureAttempts);
	const slot = createStageSlot();
	const scenes: Registry<StillScene> = {};
	const frames: Registry<HTMLElement> = {};
	const images: Registry<HTMLCanvasElement> = {};
	const taken: Registry<Taken> = {};
	let snapshot = queue.read();
	let shown: Shown | undefined;
	let host: HTMLElement | undefined;
	let home: ParentNode | null = null;
	let releaseTimer: ReturnType<typeof setTimeout> | undefined;
	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let hoverTimer: ReturnType<typeof setTimeout> | undefined;
	let sizes: ResizeObserver | undefined;
	let visibility: IntersectionObserver | undefined;
	let notify = () => {};
	const subscribe = createSubscriber((update) => {
		notify = update;
		return () => (notify = () => {});
	});

	/** Moves the host into the still that holds the stage, or parks it. */
	function place() {
		if (!host) return;
		const { target } = snapshot;
		const frame = target === undefined ? undefined : frames[target];
		const scene = target === undefined ? undefined : scenes[target];
		if (target === undefined || !frame || !scene) {
			if (home && host.parentNode !== home) home.append(host);
			return;
		}
		if (host.parentNode !== frame) frame.append(host);
		if (shown?.id !== target) shown = { id: target, scene };
	}

	function sync() {
		snapshot = queue.read();
		place();
		notify();
	}

	function invalidate() {
		queue.invalidate();
		sync();
	}

	/** Takes stills again once a frame no longer fits the picture captured for it. */
	function watchSize() {
		const outdated = Object.entries(taken).some(([id, size]) => {
			const frame = frames[id];
			return frame !== undefined && size !== undefined && isOutdated(frame, size);
		});
		clearTimeout(settleTimer);
		if (outdated) settleTimer = setTimeout(invalidate, defaults.stillsResizeSettleMs);
	}

	function release() {
		queue.release();
		sync();
	}

	function activate(id: string) {
		queue.activate(id);
		sync();
	}

	function register<Element extends HTMLElement>(
		elements: Registry<Element>,
		id: string,
		observe?: (element: Element) => () => void
	): Attachment<Element> {
		return (element) =>
			untrack(() => {
				elements[id] = element;
				const stop = observe?.(element);
				sync();
				return () => {
					stop?.();
					if (elements[id] === element) delete elements[id];
				};
			});
	}

	/** Copies the frame of the still being captured and moves on to the next one. */
	function capture(drawables: readonly Drawable[], frame: HTMLCanvasElement) {
		const id = snapshot.capture;
		if (id === undefined || shown?.id !== id || drawables !== shown.scene.drawables) return;
		const still = images[id];
		const box = frames[id];
		if (!still || !box || !hasFrameAspect(frame, box)) return;
		const filled = copyFrame(frame, still);
		queue.render(id, filled);
		if (filled) {
			taken[id] = { width: box.clientWidth, aspect: box.clientWidth / box.clientHeight };
			still.dataset.captures = String(Number(still.dataset.captures ?? '0') + 1);
		} else if (queue.read().capture === id) {
			// A new list with the same shapes makes the stage draw once more and builds nothing.
			shown = { id, scene: { ...shown.scene, drawables: [...shown.scene.drawables] } };
		}
		sync();
	}

	const attachHost: Attachment<HTMLElement> = (element) =>
		untrack(() => {
			host = element;
			home = element.parentNode;
			const theme = new MutationObserver(invalidate);
			theme.observe(element.ownerDocument.documentElement, {
				attributes: true,
				attributeFilter: ['data-theme']
			});
			const resized = (sizes = new ResizeObserver(watchSize));
			const leaving = (visibility = new IntersectionObserver((entries) => {
				const live = snapshot.live === undefined ? undefined : frames[snapshot.live];
				if (entries.some((entry) => !entry.isIntersecting && entry.target === live)) release();
			}));
			for (const frame of Object.values(frames)) {
				if (!frame) continue;
				resized.observe(frame);
				leaving.observe(frame);
			}
			sync();
			return () => {
				for (const timer of [releaseTimer, settleTimer, hoverTimer]) clearTimeout(timer);
				theme.disconnect();
				resized.disconnect();
				leaving.disconnect();
				sizes = visibility = undefined;
				if (home && element.parentNode !== home) home.append(element);
				host = undefined;
			};
		});

	return {
		/** Where the shared stage stands, for the page and its tests. */
		get phase() {
			subscribe();
			return snapshot.phase;
		},
		/** The state of every still by its id. */
		get states() {
			subscribe();
			return snapshot.states;
		},
		/** The still that holds the live stage. */
		get live() {
			subscribe();
			return snapshot.live;
		},
		/** Props of the scene on the stage, or undefined while no stage should be mounted. */
		get stage() {
			subscribe();
			return snapshot.mounted ? shown?.scene : undefined;
		},
		/** The device slot of the one StageView. A stage that opens after a release waits here
		 * until the released stage deleted its device, so the stills never hold two devices. */
		slot,
		/** Supplies the scene of a still, or the error that kept it from loading. */
		setScene: (id: string, scene: StillScene | Error) => {
			if (!(scene instanceof Error)) scenes[id] = scene;
			queue.setScene(id, !(scene instanceof Error));
			sync();
		},
		/** Reports whether the stills are within reach of the viewport. Out of reach, the live
		 * still returns to its image and the parked stage is released after the grace time. */
		setNear: (near: boolean) => {
			queue.setNear(near);
			clearTimeout(releaseTimer);
			if (!near)
				releaseTimer = setTimeout(() => {
					queue.expire();
					sync();
				}, defaults.stillsReleaseDelayMs);
			sync();
		},
		/** Moves the live stage into a loaded still; every other still shows its image. */
		activate,
		/** Returns the live still to its image and parks the stage. */
		release,
		/** Starts the live stage after the pointer rested on a still, and ends it on leaving. */
		hover: (id: string, inside: boolean) => {
			clearTimeout(hoverTimer);
			if (inside) hoverTimer = setTimeout(() => activate(id), defaults.stillsHoverDelayMs);
			else if (snapshot.live === id) release();
		},
		/** Ends the live view of a still whose frame lost keyboard focus. A still that already
		 * gave the stage away ignores it: moving the stage out of a frame blurs its canvas. */
		leave: (id: string) => {
			if (snapshot.live === id) release();
		},
		/** Forward from the one StageView: copies the frame of the still being captured. */
		onRender: capture,
		/** Forward from the one StageView: WebGPU is missing, so no still gets a view. */
		onUnavailable: () => {
			queue.fail();
			sync();
		},
		/** Attachment for the element that wraps the one StageView. Its parent parks the stage. */
		host: attachHost,
		/** Attachment for the frame of one still; the stage moves into it while it is live. */
		frame: (id: string) =>
			register(frames, id, (element) => {
				sizes?.observe(element);
				visibility?.observe(element);
				return () => {
					sizes?.unobserve(element);
					visibility?.unobserve(element);
				};
			}),
		/** Attachment for the canvas that keeps the captured image of one still. */
		image: (id: string) => register(images, id)
	};
}

/** One stage serving several stills, at most one of them live. */
export type StageStills = ReturnType<typeof createStageStills>;
