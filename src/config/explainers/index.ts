import { defineSettings, settingValues } from '../setting';

/** The three explainers under a chapter hero: when they start and how large a scene may be. */
export const settings = defineSettings({
	explainerReachViewports: {
		value: 1,
		unit: 'viewport heights',
		meaning: 'Distance from the viewport at which the explainers count as within reach',
		bounds: { min: 0 },
		rationale:
			'Starts the scenes shortly before the reader arrives and costs nothing on a page that is never scrolled.'
	},
	explainerIdleTimeoutMs: {
		value: 1_500,
		unit: 'ms',
		meaning: 'Longest wait for an idle main thread before the explainers start',
		bounds: { min: 0 },
		rationale: 'The hero keeps the first frames; a busy page still shows its explainers soon.'
	},
	explainerMaxTriangles: {
		value: 60_000,
		unit: 'triangles',
		meaning: 'Maximum triangles in one explainer scene',
		bounds: { min: 1 },
		rationale:
			'A city scene stands on a valley window of up to 36,000 triangles and adds its envelope; the stage builds this within one frame.'
	},
	explainerMaxDrawables: {
		value: 96,
		unit: 'drawables',
		meaning: 'Maximum drawables in one explainer scene',
		bounds: { min: 1 },
		rationale: 'Bounds stage setup and draw calls of a mini view independently of mesh size.'
	},
	explainerMaxWords: {
		value: 60,
		unit: 'words',
		meaning: 'Maximum words in the text of one explainer',
		bounds: { min: 1 },
		principle: 'UI-3'
	},
	explainerMaxTitleWords: {
		value: 5,
		unit: 'words',
		meaning: 'Maximum words in the title of one explainer',
		bounds: { min: 1 },
		principle: 'UI-3'
	}
});

export const defaults = settingValues(settings);
