/** The pointer fields a click reads. */
export type ClickEvent = Readonly<Pick<PointerEvent, 'type' | 'clientX' | 'clientY' | 'pointerId'>>;

/** Tells a click from a drag: `read` returns true on the release of a press that moved at most
 * `slopPx` CSS pixels, so a tap selects and a drag keeps orbiting the view. */
export function createClickTracker(slopPx: number) {
	let press: { x: number; y: number; id: number } | undefined;
	return {
		read({ type, clientX: x, clientY: y, pointerId: id }: ClickEvent) {
			if (type === 'pointerdown') press = { x, y, id };
			if (type === 'pointerdown' || !press || press.id !== id) return false;
			const moved = Math.hypot(x - press.x, y - press.y) > slopPx;
			const ended = type !== 'pointermove';
			if (moved || ended) {
				const click = !moved && type === 'pointerup';
				press = undefined;
				return click;
			}
			return false;
		}
	};
}
