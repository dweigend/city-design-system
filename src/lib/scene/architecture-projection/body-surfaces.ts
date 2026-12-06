import { defaults, moduleSectionPalette } from '../../../config/architecture-study';
import type { ArchitectureSlot } from '../../world/architecture-graph';
import type { Surface } from '../surface';

const sectionStroke = {
	color: moduleSectionPalette.edge,
	width: defaults.sectionStrokePx,
	opacity: defaults.sectionStrokeOpacity,
	hidden: /* Exact arithmetic: an occluded section line has zero opacity. */ 0
} as const;

const foundation = {
	color: moduleSectionPalette.foundation,
	finish: 'matte',
	preserveColor: true
} as const;

const acrylic = {
	color: '--model-acrylic',
	finish: 'glass',
	opacity: '--alpha-acrylic',
	preserveColor: true
} as const;

const acrylicRim = { color: '--model-acrylic', finish: 'matte', preserveColor: true } as const;
const recess = { color: '--cobalt-900', finish: 'matte', preserveColor: true } as const;

/** Base surfaces for architectural material slots. */
export const bodySurfaces = {
	module: { color: '--model-pink', finish: 'matte', preserveColor: true },
	guest: { color: '--model-yellow', finish: 'matte', preserveColor: true },
	pocket: recess,
	reveal: recess,
	glazing: acrylic,
	shell: acrylic,
	coping: acrylicRim,
	collar: acrylicRim,
	carrier: foundation,
	span: { color: '--model-orange', finish: 'matte', preserveColor: true },
	// The pier and its footing read as one material (#267).
	support: foundation,
	gangway: { color: '--model-cork', finish: 'matte', preserveColor: true },
	port: { color: '--model-blue', finish: 'matte', preserveColor: true },
	plinth: { color: moduleSectionPalette.grade, finish: 'matte', stroke: sectionStroke },
	foundation,
	basement: { color: moduleSectionPalette.basement, finish: 'matte', preserveColor: true },
	root: foundation,
	'stratum-upper': {
		color: moduleSectionPalette.upper,
		finish: 'matte',
		preserveColor: true,
		stroke: sectionStroke
	},
	'stratum-lower': {
		color: moduleSectionPalette.lower,
		finish: 'matte',
		preserveColor: true,
		stroke: sectionStroke
	},
	tunnel: recess
} as const satisfies Record<ArchitectureSlot, Surface>;
