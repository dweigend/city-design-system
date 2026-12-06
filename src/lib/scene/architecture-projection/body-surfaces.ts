import { defaults, moduleSectionPalette } from '../../../config/architecture-study';
import type { ArchitectureSlot } from '../../world/architecture-graph';
import type { Surface } from '../surface';

const sectionStroke = {
	color: moduleSectionPalette.edge,
	width: defaults.sectionStrokePx,
	opacity: defaults.sectionStrokeOpacity,
	hidden: /* Exact arithmetic: an occluded section line has zero opacity. */ 0
} as const;

const structure = {
	color: '--scheme-structure',
	finish: 'matte',
	surfaceRole: 'structure'
} as const;

const acrylic = {
	finish: 'glass',
	surfaceRole: 'body',
	opacity: '--alpha-acrylic'
} as const;

const matte = { finish: 'matte' } as const;
const body = { ...matte, surfaceRole: 'body' } as const;
const accent = { ...matte, surfaceRole: 'accent' } as const;
const ground = { ...matte, surfaceRole: 'ground', stroke: sectionStroke } as const;
const acrylicRim = { ...body, color: '--scheme-coping' } as const;
const recess = { ...body, color: '--scheme-recess' } as const;

/** Base surfaces for architectural material slots. */
export const bodySurfaces = {
	module: { ...body, color: '--model-pink' },
	guest: { ...body, color: '--scheme-guest' },
	pocket: recess,
	reveal: recess,
	glazing: { ...acrylic, color: '--scheme-glazing' },
	shell: { ...acrylic, color: '--scheme-shell' },
	coping: acrylicRim,
	collar: acrylicRim,
	carrier: structure,
	span: { ...accent, color: '--scheme-span' },
	// The pier and its footing read as one material (#267).
	support: structure,
	gangway: { ...matte, color: '--cat-business', surfaceRole: 'flow', flat: true },
	port: { ...accent, color: '--scheme-port' },
	plinth: { ...ground, color: '--scheme-plinth' },
	foundation: structure,
	basement: { ...body, color: '--scheme-basement' },
	root: structure,
	'stratum-upper': { ...ground, color: '--scheme-stratum-upper' },
	'stratum-lower': { ...ground, color: '--scheme-stratum-lower' },
	tunnel: recess
} as const satisfies Record<ArchitectureSlot, Surface>;
