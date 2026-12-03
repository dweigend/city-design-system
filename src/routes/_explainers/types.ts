import type { StillScene } from '$lib/scene/stage-stills';
import type { View, ViewFit } from '$lib/scene/stage';
import type { Drawable } from '$lib/scene/surface';
import type { ExplainerModule } from '$lib/ui/explainer';

/** Named drawable lists of one scene, in drawing order. */
export type ExplainerLayers = Readonly<Record<string, readonly Drawable[]>>;

/** What a chapter worker sends for one explainer: geometry in layers and cloneable values
 * that the page needs to frame or present it. */
export type ExplainerScene<Data = unknown> = Readonly<{ layers: ExplainerLayers; data?: Data }>;

/** The three scene builders of a chapter by explainer id. Each runs once, from fixed inputs. */
export type ExplainerScenes = Readonly<Record<string, () => ExplainerScene>>;

type Composed = Pick<StillScene, 'drawables'> & Partial<Pick<StillScene, 'fit' | 'presentation'>>;

/** One explainer: its text, the modules behind it and the camera of its mini view. */
export type ExplainerItem = Readonly<{
	id: string;
	title: string;
	text: string;
	/** Describes the picture for readers who cannot see it. */
	label: string;
	modules: readonly ExplainerModule[];
	view: View;
	fit?: ViewFit;
	/** Builds the camera fit and the presentation that hold functions and therefore cannot cross
	 * the worker boundary. Without it the layers are drawn in order with the item's fit. */
	compose?(scene: ExplainerScene): Composed;
}>;

/** The explainers of one chapter: exactly three, drawn by one short-lived worker. */
export type Explainers = Readonly<{
	/** Frames kilometer-scale terrain, as the chapter's hero does. */
	landscape?: boolean;
	/** Opens the chapter's worker, which sends its three scenes and is then closed. */
	open: () => Worker;
	items: readonly [ExplainerItem, ExplainerItem, ExplainerItem];
}>;

/** Declares the three explainers of a chapter. Throws RangeError for a repeated id. */
export function defineExplainers(explainers: Explainers): Explainers {
	const ids = new Set(explainers.items.map(({ id }) => id));
	if (ids.size !== explainers.items.length) throw new RangeError('Explainer ids must differ');
	return Object.freeze(explainers);
}

/** Turns a received scene into the stage props of one still. */
export function composeScene(item: ExplainerItem, scene: ExplainerScene): StillScene {
	const composed = item.compose?.(scene) ?? { drawables: Object.values(scene.layers).flat() };
	return {
		view: item.view,
		display: 'normal',
		label: item.label,
		fit: item.fit,
		...composed
	};
}
