type Point = Readonly<{ x: number; y: number }>;
export type Drag = 'orbit' | 'pan';

export function point(event: MouseEvent | Touch): Point {
	return { x: event.clientX, y: event.clientY };
}

function touchFrame(touches: TouchList) {
	const [first, second] = touches;
	if (!first) return undefined;
	return second
		? {
				point: { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
				distance: Math.max(
					1,
					Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
				)
			}
		: { point: point(first), distance: /* Exact arithmetic: a lone touch has unit zoom. */ 1 };
}

export function touchNavigation(
	canvas: HTMLCanvasElement,
	signal: AbortSignal,
	primaryDrag: () => Drag | undefined,
	fullscreen: () => boolean,
	rotate: (from: Point, to: Point) => void,
	move: (from: Point, to: Point, ratio?: number) => void,
	dragSlopPx: number
) {
	let previous: ReturnType<typeof touchFrame>;
	let intent: 'pending' | 'camera' | 'page' = 'pending';
	let paired = false;
	canvas.addEventListener(
		'touchstart',
		(event) => {
			previous = touchFrame(event.targetTouches);
			paired = event.targetTouches.length > 1;
			intent = paired || fullscreen() ? 'camera' : 'pending';
		},
		{ signal, passive: true }
	);
	canvas.addEventListener(
		'touchmove',
		(event) => {
			const touches = event.targetTouches;
			const next = touchFrame(touches);
			if (!previous || !next || !event.cancelable || intent === 'page') return;
			if (paired) {
				if (touches.length < 2) return;
				event.preventDefault();
				move(previous.point, next.point, next.distance / previous.distance);
			} else {
				const mode = primaryDrag();
				if (!mode) return;
				if (intent === 'pending') {
					const dx = next.point.x - previous.point.x;
					const dy = next.point.y - previous.point.y;
					if (Math.hypot(dx, dy) <= dragSlopPx) return;
					intent = Math.abs(dx) > Math.abs(dy) ? 'camera' : 'page';
					if (intent === 'page') return;
				}
				event.preventDefault();
				if (mode === 'orbit') rotate(previous.point, next.point);
				else move(previous.point, next.point);
			}
			previous = next;
		},
		{ signal, passive: false }
	);
	for (const type of ['touchend', 'touchcancel'] as const) {
		canvas.addEventListener(
			type,
			(event) => {
				previous = touchFrame(event.targetTouches);
			},
			{ signal, passive: true }
		);
	}
}
