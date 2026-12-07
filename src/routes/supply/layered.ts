import type { Presentation } from '../../lib/scene/stage';
import type { Drawable } from '../../lib/scene/surface';

/**
 * Shows moving parts over a context that has its own presentation. The context is styled per
 * viewport and the moving parts follow it unchanged, so the joined list keeps its order and is
 * rebuilt only when the context hands out a new one.
 */
export function layerPresentation(
	context: Presentation,
	moving: readonly Drawable[]
): Presentation {
	let styled: readonly Drawable[] | undefined;
	let shown: readonly Drawable[] = [];
	return (viewport) => {
		const next = context(viewport);
		if (next !== styled) {
			styled = next;
			shown = [...next, ...moving];
		}
		return shown;
	};
}
