import type { OrthographicCamera, Scene } from 'three/webgpu';
import { defaults } from '../../../config/stage';
import type { Vec3 } from '../../core/geometry';
import type { Drawable, Presentation, Viewport } from '../surface';
import { cameraFrame, fitCamera, type CameraFrame, type ViewFit } from './camera';
import { displayTerrainAnchor, type createContent, type TerrainAnchor } from './content';
import { setStrokeDepth, type strokeMaterials } from './edges';
import type { StageGpu } from './renderer';
import type { stageState } from './state';
import type { createStyle } from './style';

type FrameOptions = {
	canvas: HTMLCanvasElement;
	camera: OrthographicCamera;
	scene: Scene;
	gpu: StageGpu;
	state: ReturnType<typeof stageState>;
	content: ReturnType<typeof createContent>;
	strokes: ReturnType<typeof strokeMaterials>;
	styleContent: ReturnType<typeof createStyle>;
	landscape: boolean;
	onViewport?: (viewport: Viewport) => void;
};
type FrameFit = { aspect: number; widthPx: number; fit?: ViewFit };

function publishFrame(canvas: HTMLCanvasElement, values: Readonly<Record<string, string>>) {
	const { dataset } = canvas;
	for (const [key, value] of Object.entries(values))
		if (dataset[key] !== value) dataset[key] = value;
}

export function createStageFrames({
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
}: FrameOptions) {
	const { renderer } = gpu;
	let viewport: Viewport = {
		width: /* Exact arithmetic: unit viewport before the first fit. */ 1,
		metersPerPixel: /* Exact arithmetic: unit scale before the first fit. */ 1,
		center: /* Exact arithmetic: viewport starts at the origin. */ [0, 0, 0]
	};
	let present: Presentation | undefined;
	let presentAt: Viewport | undefined;
	let presented: readonly Drawable[] | undefined;
	let displayedFrame: CameraFrame | undefined;
	let styled:
		| {
				display: ReturnType<typeof state.read>['display'];
				dark: boolean;
				ground: ReturnType<typeof createContent>['ground'];
		  }
		| undefined;
	let frameCount = 0;

	function updatePresentation(width: number, looked: Vec3, widthPx: number) {
		if (
			viewport.width !== width ||
			viewport.metersPerPixel !== width / widthPx ||
			viewport.center.some((value, axis) => value !== looked[axis])
		) {
			viewport = { width, metersPerPixel: width / widthPx, center: looked };
			onViewport?.(viewport);
		}
		if (present && presentAt !== viewport) {
			presentAt = viewport;
			const next = present(viewport);
			if (next !== presented) {
				content.style(next);
				styled = undefined;
			}
			presented = next;
		}
	}

	function render(fitting: FrameFit) {
		const { view, display, drawableCount, geometryBatchCount, geometryBuildCount } = state.read();
		const start = performance.now();
		const bounds = content.bounds;
		const framing = fitCamera(view, bounds, fitting.aspect, landscape, fitting.fit);
		const width = framing.halfWidth * 2;
		const looked = framing.center;
		updatePresentation(width, looked, fitting.widthPx);
		const year = content.prepareYear();
		const ground = content.ground;
		const dark = canvas.ownerDocument.documentElement.dataset.theme === 'dark';
		if (styled?.display !== display || styled.dark !== dark || styled.ground !== ground) {
			styleContent(display, dark);
			styled = { display, dark, ground };
		}
		const clipping = content.clippingBounds;
		const { center, eye, up, halfWidth, halfHeight, near, far } =
			clipping === bounds
				? framing
				: fitCamera(view, bounds, fitting.aspect, landscape, fitting.fit, clipping);
		Object.assign(camera, {
			left: -halfWidth,
			right: halfWidth,
			top: halfHeight,
			bottom: -halfHeight,
			near,
			far
		});
		camera.position.set(...eye);
		camera.up.set(...up);
		camera.lookAt(...center);
		camera.updateProjectionMatrix();
		camera.getWorldDirection(strokes.eye.value).negate();
		setStrokeDepth(strokes, camera, clipping, width / fitting.widthPx);

		try {
			renderer.render(scene, camera);
			const hit = content.captureHit(year);
			displayedFrame = {
				...cameraFrame({ center, eye, up, halfWidth, halfHeight, near, far }, fitting.widthPx),
				hit
			};
			frameCount++;
			publishFrame(canvas, {
				stageReady: 'true',
				stageFrames: String(frameCount),
				stageBuilds: String(geometryBatchCount),
				stageDrawableBuilds: String(geometryBuildCount),
				stageDrawables: String(drawableCount),
				stageChunkBuilds: String(content.chunkBuilds),
				stageDrawCalls: String(renderer.info.render.drawCalls),
				stageMaterials: String(content.materialCount),
				stageView: view,
				stageDisplay: display,
				stageTheme: dark ? 'dark' : 'light',
				stageWidth: String(width),
				stageCenter: center.join(','),
				stageDirection: displayedFrame.direction.join(','),
				stageFrameCpuMs: (performance.now() - start).toFixed(defaults.stageTimingDigits)
			});
		} finally {
			gpu.stop();
		}
	}

	return {
		render,
		readViewport: () => viewport,
		readDisplayed: () => displayedFrame,
		clearDisplayed() {
			displayedFrame = undefined;
		},
		setPresentation(presentation?: Presentation) {
			present = presentation;
			presentAt = undefined;
			presented = undefined;
			styled = undefined;
		},
		readFrame(next: ViewFit, aspect: number, widthPx: number) {
			const framing = fitCamera(state.read().view, content.bounds, aspect, landscape, next);
			const camera = cameraFrame(framing, widthPx);
			const width = framing.halfWidth * 2;
			const nextViewport = { width, metersPerPixel: camera.metersPerPixel, center: camera.center };
			const sameViewport =
				presentAt !== undefined &&
				presentAt.width === nextViewport.width &&
				presentAt.metersPerPixel === nextViewport.metersPerPixel &&
				presentAt.center.every((value, axis) => value === nextViewport.center[axis]);
			let nextPresentation: readonly Drawable[] | undefined;
			const readPresentation = () =>
				(nextPresentation ??= sameViewport ? presented : present?.(nextViewport));
			return {
				...camera,
				hit: content.hit,
				locateGround: (point: Vec3, direction: Vec3) => {
					if (sameViewport) return content.locateGround(point, direction);
					const next = readPresentation();
					if (!next) return content.locateGround(point, direction);
					const previous = presented ?? content.parts.map(({ drawable }) => drawable);
					const { display } = state.read();
					const dark = canvas.ownerDocument.documentElement.dataset.theme === 'dark';
					content.style(next);
					styleContent(display, dark);
					try {
						return content.locateGround(point, direction);
					} finally {
						content.style(previous);
						styleContent(display, dark);
					}
				},
				displayGround: (anchor: TerrainAnchor) =>
					displayTerrainAnchor(
						anchor,
						readPresentation()?.[anchor.index] ?? content.parts[anchor.index].drawable
					)
			};
		}
	};
}
