import { defaults } from '../../../config/stage';
import type { Vec2 } from '../../core/geometry';
import { OrthographicCamera, Scene } from 'three/webgpu';
import type { Display, Drawable, Presentation, Viewport } from '../surface';
import { pickGround, readRay, type View, type ViewFit } from './camera';
import { strokeMaterials } from './edges';
import { createContent } from './content';
import { createStageFrames } from './draw-frame';
import { readPartTransform, type PartTransform } from './dissection';
import { createStyle } from './style';
import type { StageGpu } from './renderer';
import { stageState } from './state';
import { drawingPalette } from './tone';

export type StageOptions = {
	canvas: HTMLCanvasElement;
	landscape?: boolean;
	fit?: ViewFit;
	/** Submit content updates after pending effects, before the next browser frame. */
	flushOnShow?: boolean;
	onViewport?: (viewport: Viewport) => void;
	onRender?: (drawables: readonly Drawable[]) => void;
};

export type { StageGpu } from './renderer';

export async function createStage(
	{ canvas, landscape = false, fit: initialFit, flushOnShow, onViewport, onRender }: StageOptions,
	open: (canvas: HTMLCanvasElement) => Promise<StageGpu>
) {
	const gpu = await open(canvas);
	const { renderer, hardware, adapterName } = gpu;
	const state = stageState(hardware, adapterName);
	const scene = new Scene();
	const camera = new OrthographicCamera();
	const strokes = strokeMaterials(landscape);
	const palette = drawingPalette();
	const content = createContent(strokes, palette, landscape);
	scene.add(content.group);
	const fitting = {
		aspect: /* Exact arithmetic: unit viewport aspect before resize. */ 1,
		widthPx: /* Exact arithmetic: unit viewport width before resize. */ 1,
		fit: initialFit
	};
	const styleContent = createStyle(canvas, content, palette, strokes, scene, landscape);
	const frames = createStageFrames({
		canvas,
		camera,
		scene,
		gpu,
		state,
		content,
		strokes,
		styleContent,
		landscape,
		onViewport
	});
	let frame: number | undefined;
	let closing: Promise<void> | undefined;
	let work: (() => boolean) | undefined;
	let stale = false;
	let fitChanged = false;
	let shown: readonly Drawable[] = [];
	let present: Presentation | undefined;
	const partTransforms = new Map<string, NonNullable<Drawable['vertical']>>();

	function withPartTransforms(drawables: readonly Drawable[]) {
		if (!partTransforms.size) return drawables;
		return drawables.map((drawable) => {
			const vertical = partTransforms.get(drawable.id);
			return vertical ? { ...drawable, vertical } : drawable;
		});
	}

	function draw() {
		stale = true;
		schedule();
	}

	function schedule() {
		if (closing || frame !== undefined) return;
		frame = requestAnimationFrame(() => {
			frame = undefined;
			if (work && !work()) work = undefined;
			// An input callback may change the fit earlier in this same browser frame.
			// Keep the next frame available during movement so we do not draw every other frame.
			if (work || fitChanged) schedule();
			fitChanged = false;
			render();
		});
	}

	function render() {
		// A frame that only ran work, with nothing shown or moved, keeps the last image.
		if (closing || !stale) return;
		stale = false;
		frames.render(fitting);
		onRender?.(shown);
	}

	const theme = new MutationObserver(draw);
	theme.observe(canvas.ownerDocument.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme', 'data-scheme']
	});
	Object.assign(canvas.dataset, { stageAdapter: adapterName, stageHardware: String(hardware) });

	return {
		/** Replaces the list, retaining geometry for unchanged IDs, shapes and stroke modes. */
		show(drawables: readonly Drawable[], presentation?: Presentation) {
			if (closing) return;
			const start = performance.now();
			const builds = content.show(drawables);
			shown = drawables;
			present = presentation;
			partTransforms.clear();
			frames.setPresentation(presentation);
			if (builds)
				canvas.dataset.stageMeshMs = (performance.now() - start).toFixed(
					defaults.stageTimingDigits
				);
			state.show(drawables, builds);
			draw();
			if (flushOnShow) queueMicrotask(render);
		},
		/** Sets the displayed Z scale and offset of a shown part, retaining its geometry. */
		setPartTransform(id: string, matrix: PartTransform) {
			if (closing || !shown.some((drawable) => drawable.id === id)) return;
			partTransforms.set(id, readPartTransform(matrix));
			const presentation = present;
			if (presentation)
				frames.setPresentation((viewport) => withPartTransforms(presentation(viewport)));
			else {
				content.style(withPartTransforms(shown));
				frames.setPresentation();
			}
			draw();
		},
		/** Runs `task` once at the start of each frame while it returns true, so budgeted work can
		 * share the stage's frame loop. A new task replaces the previous one. */
		setWork(task: (() => boolean) | undefined) {
			if (closing) return;
			work = task;
			if (task) schedule();
		},
		/** Sets the stage timeline position through one float32 uniform. Omit for zero.
		 * Finite positions from -1e9 (inclusive) to 1e9 (exclusive) are supported after float32 rounding.
		 * A change schedules a frame. An unsupported position throws RangeError. */
		setYear(year?: number) {
			if (!closing && content.setYear(year)) draw();
		},
		/** Sets the fitted view. Throws RangeError for an unknown view. */
		setView(view: View) {
			if (!closing && state.setView(view)) draw();
		},
		/** Sets the surface display. Throws RangeError for an unknown display. */
		setDisplay(display: Display) {
			if (!closing && state.setDisplay(display)) draw();
		},
		/** Changes the orthographic framing without rebuilding geometry. Omit to reset. */
		setFit(next?: ViewFit) {
			if (closing || fitting.fit === next) return;
			fitting.fit = next;
			fitChanged = true;
			draw();
		},
		/** Reads the current fitted camera width and scale. */
		readViewport: frames.readViewport,
		/** Reads ground at a CSS pixel offset from the last displayed image center. */
		pickGround: (offset: Vec2) => pickGround(frames.readDisplayed(), offset),
		/** Reads the camera ray at the same offset as pickGround, once a frame has rendered. */
		readRay: (offset: Vec2) => readRay(frames.readDisplayed(), offset),
		/** Reads the image axes and scale the stage would use for another fit. */
		readFrame: (next: ViewFit) => frames.readFrame(next, fitting.aspect, fitting.widthPx),
		/** Resizes to CSS pixels with a device pixel ratio of at most two. */
		resize(widthCSS: number, heightPx: number) {
			if (closing) return;
			const width = Math.max(1, Math.round(widthCSS));
			const height = Math.max(1, Math.round(heightPx));
			fitting.widthPx = width;
			fitting.aspect = width / height;
			renderer.setDrawingBufferSize(
				width,
				height,
				Math.min(devicePixelRatio, defaults.stageMaxPixelRatio)
			);
			draw();
		},
		/** Returns a detached observation. Geometry builds are cumulative per drawable. */
		read: state.read,
		/** Cancels rendering, disconnects the observer and awaits GPU release. Idempotent. */
		delete() {
			return (closing ??= (async () => {
				if (frame !== undefined) cancelAnimationFrame(frame);
				theme.disconnect();
				try {
					frames.clearDisplayed();
					scene.remove(content.group);
					content.delete();
				} finally {
					try {
						for (const material of strokes.materials) material.dispose();
						for (const key of Object.keys(canvas.dataset))
							if (key.startsWith('stage')) delete canvas.dataset[key];
					} finally {
						await gpu.delete();
					}
				}
			})());
		}
	};
}
