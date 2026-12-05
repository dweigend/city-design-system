import { defineSettings, settingValues } from '../setting';

/** Layout and viewport defaults of the shared node-graph editor. */
export const settings = defineSettings({
	columnGapPx: {
		value: 220,
		unit: 'flow px',
		meaning: 'Horizontal step between the ranks of an automatically placed graph',
		rationale: 'Leaves a short run of edge between a node of the CSS node width and the next rank.'
	},
	lineHeightPx: {
		value: 18,
		unit: 'flow px',
		meaning: 'Estimated height of one node line: the header, a port or a parameter row',
		rationale: 'Matches the port row of the node style, so stacked nodes clear each other.'
	},
	slotGapPx: {
		value: 24,
		unit: 'flow px',
		meaning: 'Vertical space between automatically placed nodes that share a rank',
		rationale: 'Keeps the edges that enter a lower node apart from the node above.'
	},
	addGapPx: {
		value: 40,
		unit: 'flow px',
		meaning: 'Horizontal space between the graph and a node added from the palette',
		rationale: 'Places the new node in free space, so none of its handles hides under another node.'
	},
	bandGapPx: {
		value: 40,
		unit: 'flow px',
		meaning: 'Extra space between two wrapped bands of ranks',
		rationale: 'Keeps the edges that return to the next band apart from the nodes above.'
	},
	wrapColumns: {
		value: 3,
		unit: 'ranks',
		meaning: 'Ranks per band before an automatic layout wraps to a new band',
		rationale: 'Keeps a long pipeline close to the aspect of a side panel, so text stays legible.',
		bounds: { min: 1 }
	},
	fitPaddingPx: {
		value: 20,
		unit: 'CSS px',
		meaning: 'Margin left around the graph when the view fits it',
		rationale: 'Keeps outer handles clear of the panel border.'
	},
	minZoom: {
		value: 0.25,
		unit: 'scale',
		meaning: 'Smallest zoom of the graph view',
		rationale: 'Still shows the outline of a graph of a few dozen nodes in a phone panel.'
	},
	readableZoom: {
		value: 0.92,
		unit: 'scale',
		meaning: 'Smallest zoom of the first view of a graph',
		rationale:
			'Keeps the 11 px node text at least 10 px tall; a larger graph opens at its start and pans.'
	},
	maxZoom: {
		value: 2,
		unit: 'scale',
		meaning: 'Largest zoom of the graph view',
		rationale: 'Enough to read a port name on a phone without losing the node.'
	},
	zoomDurationMs: {
		value: 160,
		unit: 'ms',
		meaning: 'Duration of a zoom or fit triggered by a control',
		rationale: 'Short enough to feel direct, long enough to keep orientation.'
	}
});

export const defaults = settingValues(settings);
