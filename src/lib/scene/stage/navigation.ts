import { defaults } from '../../../config/stage';
import { scaled, sum, type Vec2, type Vec3 } from '../../core/geometry';
import { anchoredPan, groundAt, orbitAxes, type CameraFrame, type ViewFit } from './camera';

import { point, touchNavigation, type Drag } from './touch-navigation';

type Point = Readonly<{ x: number; y: number }>;
type NavigationFit = Readonly<{
	zoom: number;
	offset: Vec2;
	orbit?: Vec2;
	translation?: Vec3;
}>;

/** Positive, finite relative zoom bounds, inclusive. */
export type ZoomLimits = Readonly<{ minZoom?: number; maxZoom?: number }>;
type NavigationOptions = ZoomLimits &
	Readonly<{
		wheelRequiresFocus?: boolean;
		resetKey?: boolean;
		touchOrbit?: () => boolean;
		dragSlopPx?: number;
	}>;

/** Pointer and keyboard navigation. With `readFrame`, a zoom keeps the ground point under the
 * cursor exactly, even when the fitted camera tilts with the frame width. Primary drag orbits
 * by default. A host can return true for pan or false to reserve primary drag for editing.
 * Limits default to 0.55 and 32. The caller must delete the listeners on unmount. */
export function stageNavigation(
	canvas: HTMLCanvasElement,
	readScale: () => number,
	fit: (value: ViewFit) => void,
	readFrame?: (value: NavigationFit) => CameraFrame,
	panOnDrag?: () => boolean | undefined,
	{
		minZoom = defaults.navigationMinZoom,
		maxZoom = defaults.navigationMaxZoom,
		wheelRequiresFocus = false,
		resetKey = true,
		touchOrbit,
		dragSlopPx = /* Exact arithmetic: no waiting distance when the host has no tap handling. */ 0
	}: NavigationOptions = {}
) {
	if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || minZoom <= 0 || maxZoom < minZoom)
		throw new RangeError('Expected finite, positive and ordered zoom limits');
	const clampZoom = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom));
	const initialZoom = clampZoom(/* Exact arithmetic: unit zoom applies no magnification. */ 1);
	let zoom = initialZoom;
	let offset: Vec2 = /* Exact arithmetic: zero pan offset. */ [0, 0];
	let orbit: Vec2 | undefined;
	let translation: Vec3 | undefined;
	let metersPerPixel = 1;
	let previousScale = 1;
	let drag: { id: number; point: Point; mode: Drag; owned: boolean } | undefined;

	function currentFit(next = zoom): NavigationFit {
		return { zoom: next, offset, ...(orbit && { orbit }), ...(translation && { translation }) };
	}

	function translate([x, y]: Vec2, frame?: CameraFrame) {
		if (orbit) {
			const { right, imageUp } = frame ?? orbitAxes(orbit);
			translation = sum(
				translation ?? /* Exact arithmetic: zero translation in world space. */ [0, 0, 0],
				sum(scaled(right, x), scaled(imageUp, y))
			);
		} else offset = [offset[0] + x, offset[1] + y];
	}

	function scale() {
		const measured = readScale();
		if (measured !== previousScale) metersPerPixel = measured;
		previousScale = measured;
		return metersPerPixel;
	}

	function move(from: Point, to: Point, ratio = /* Exact arithmetic: unit zoom. */ 1) {
		const previous = scale();
		const next = clampZoom(zoom * ratio);
		if (next === zoom) {
			const dx = from.x - to.x;
			const dy = to.y - from.y;
			if (dx === 0 && dy === 0) return;
			const frame = readFrame?.(currentFit());
			const pixel = frame?.metersPerPixel ?? previous;
			translate([dx * pixel, dy * pixel], frame);
			fit(currentFit());
			return;
		}
		const nextScale = (previous * zoom) / next;
		const rect = canvas.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;
		if (readFrame) {
			const current = readFrame(currentFit());
			const destination = readFrame(currentFit(next));
			const anchor = groundAt(current, [from.x - x, from.y - y], destination);
			translate(anchoredPan(destination, anchor, [to.x - x, to.y - y]), destination);
		} else
			translate([
				(from.x - x) * previous - (to.x - x) * nextScale,
				(to.y - y) * nextScale - (from.y - y) * previous
			]);
		metersPerPixel = nextScale;
		zoom = next;
		fit(currentFit());
	}

	function rotate(from: Point, to: Point) {
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		if (dx === 0 && dy === 0) return;
		const rect = canvas.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const frame = orbit ? undefined : readFrame?.(currentFit());
		const bearing =
			orbit?.[0] ?? (frame ? Math.atan2(frame.right[1], frame.right[0]) : defaults.stageBearingRad);
		const elevation =
			orbit?.[1] ??
			(frame ? Math.asin(Math.min(1, frame.direction[2])) : defaults.stageElevationRad);
		orbit = [
			bearing - (dx / rect.width) * defaults.stageOrbitBearingRate,
			Math.max(
				defaults.stageOrbitMinElevationRad,
				Math.min(
					defaults.stageOrbitMaxElevationRad,
					elevation + (dy / rect.height) * defaults.stageOrbitElevationRate
				)
			)
		];
		fit(currentFit());
	}

	function fullscreen() {
		return canvas.ownerDocument.fullscreenElement?.contains(canvas) ?? false;
	}

	function primaryDrag(): Drag | undefined {
		const pan = panOnDrag?.();
		if (pan === false) return undefined;
		return pan ? 'pan' : 'orbit';
	}

	function reset() {
		zoom = initialZoom;
		offset = /* Exact arithmetic: zero pan offset. */ [0, 0];
		orbit = undefined;
		translation = undefined;
		previousScale = NaN;
		fit(initialZoom === 1 ? {} : { zoom: initialZoom });
	}

	const listeners = new AbortController();
	const { signal } = listeners;
	canvas.addEventListener(
		'wheel',
		(event) => {
			if (wheelRequiresFocus && canvas.ownerDocument.activeElement !== canvas && !fullscreen())
				return;
			event.preventDefault();
			const delta =
				event.deltaY *
				(event.deltaMode === /* Exact arithmetic: DOM wheel delta mode for lines. */ 1
					? defaults.stageWheelLinePx
					: event.deltaMode === /* Exact arithmetic: DOM wheel delta mode for pages. */ 2
						? canvas.clientHeight
						: 1);
			move(point(event), point(event), Math.exp(-delta * defaults.stageWheelZoomRate));
		},
		{ signal, passive: false }
	);
	canvas.addEventListener(
		'pointerdown',
		(event) => {
			if (event.pointerType === 'touch' || drag) return;
			const mode = mouseDrag(event);
			if (!mode) return;
			const owned = dragSlopPx === 0 || event.button !== 0 || event.shiftKey || event.altKey;
			canvas.focus({ preventScroll: true });
			canvas.setPointerCapture(event.pointerId);
			drag = { id: event.pointerId, point: point(event), mode, owned };
		},
		{ signal, capture: true }
	);
	canvas.addEventListener(
		'pointermove',
		(event) => {
			if (drag?.id !== event.pointerId) return;
			const next = point(event);
			if (!drag.owned && Math.hypot(next.x - drag.point.x, next.y - drag.point.y) <= dragSlopPx)
				return;
			drag.owned = true;
			if (drag.mode === 'orbit') rotate(drag.point, next);
			else move(drag.point, next);
			drag.point = next;
		},
		{ signal, capture: true }
	);
	// The browser releases capture after up or cancel. Keep ownership through all
	// three events so a camera gesture cannot end an editing gesture.
	canvas.addEventListener(
		'lostpointercapture',
		(event) => {
			if (drag?.id === event.pointerId) drag = undefined;
		},
		{ signal }
	);
	canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
	canvas.addEventListener('auxclick', (event) => event.preventDefault(), { signal });
	touchNavigation(
		canvas,
		signal,
		() => (touchOrbit?.() ? 'orbit' : primaryDrag()),
		fullscreen,
		rotate,
		move,
		dragSlopPx
	);

	function mouseDrag(event: PointerEvent): Drag | undefined {
		if (
			event.button === /* Exact arithmetic: DOM mouse button code for secondary. */ 2 ||
			(event.button === 0 && event.shiftKey)
		)
			return 'pan';
		if (event.button === 1 || (event.button === 0 && event.altKey)) return 'orbit';
		if (event.button === 0) return primaryDrag();
	}

	canvas.addEventListener(
		'keydown',
		(event) => {
			const rect = canvas.getBoundingClientRect();
			const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
			const dx =
				defaults.stageKeyPanPx *
				(Number(event.key === 'ArrowLeft') - Number(event.key === 'ArrowRight'));
			const dy =
				defaults.stageKeyPanPx *
				(Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown'));
			const ratio =
				event.key === '+' || event.key === '='
					? defaults.stageKeyZoomIn
					: event.key === '-'
						? /* Exact arithmetic: reciprocal reverses one zoom-in step. */ 1 /
							defaults.stageKeyZoomIn
						: 1;
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			if (event.key === 'Home' || (resetKey && event.key.toLowerCase() === 'r')) reset();
			else if (event.shiftKey && (dx || dy)) rotate(center, { x: center.x + dx, y: center.y + dy });
			else if (dx || dy || ratio !== 1) move(center, { x: center.x + dx, y: center.y + dy }, ratio);
			else return;
			event.preventDefault();
		},
		{ signal }
	);

	try {
		if (initialZoom !== 1) reset();
	} catch (error) {
		listeners.abort();
		throw error;
	}

	return {
		reset,
		/** True once navigation claims a pointer, through release of its capture. */
		owns: (pointerId: number) => drag?.id === pointerId && drag.owned,
		delete() {
			drag = undefined;
			listeners.abort();
		}
	};
}
