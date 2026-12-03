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
		value: 36_000,
		unit: 'triangles',
		meaning: 'Maximum triangles in one explainer scene',
		bounds: { min: 1 },
		rationale:
			'The size of the largest valley window. A scene sends only what its picture draws, so the stage builds it within one frame.'
	},
	explainerMaxDrawables: {
		value: 64,
		unit: 'drawables',
		meaning: 'Maximum drawables in one explainer scene',
		bounds: { min: 1 },
		rationale: 'Bounds stage setup and draw calls of a mini view independently of mesh size.'
	},
	explainerMaxTerrainFields: {
		value: 1,
		unit: 'fields',
		meaning: 'Maximum distinct terrain fields in one explainer scene',
		bounds: { min: 0 },
		rationale: 'A mini view stands on one ground; each field is a texture the stage uploads.'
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
