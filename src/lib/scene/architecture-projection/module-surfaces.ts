import type { PlaceableObject } from '../../core/object';
import { defaults as spatialDefaults } from '../../../config/spatial-module-presentation';
import { defaults, moduleSectionPalette } from '../../../config/architecture-study';
import { resolveSurfaces, type Drawable, type SurfaceAssignment } from '../surface';

const sectionStroke = {
	color: moduleSectionPalette.edge,
	width: defaults.sectionStrokePx,
	opacity: defaults.sectionStrokeOpacity,
	hidden: /* Exact arithmetic: an occluded section line has zero opacity. */ 0
} as const;

/** Color and finish of the module-study slots: a white module body, a yellow selected body, a
 * red body without bearing, a clear cell offered for growth, an orange collar at every placed
 * joint (FORM-5), a cork gangway, a blue port picked as the first end and a red port that did
 * not fit. */
export const moduleStudySurfaces = {
	plinth: { color: moduleSectionPalette.grade, finish: 'matte', stroke: sectionStroke },
	'upper-stratum': {
		color: moduleSectionPalette.upper,
		finish: 'matte',
		preserveColor: true,
		stroke: sectionStroke
	},
	'lower-stratum': {
		color: moduleSectionPalette.lower,
		finish: 'matte',
		preserveColor: true,
		stroke: sectionStroke
	},
	foundation: { color: moduleSectionPalette.foundation, finish: 'matte', preserveColor: true },
	basement: { color: moduleSectionPalette.basement, finish: 'matte', preserveColor: true },
	module: { color: '--model-white', finish: 'matte', preserveColor: true },
	selected: { color: '--model-yellow', finish: 'matte', preserveColor: true },
	unsupported: { color: '--model-red', finish: 'matte', preserveColor: true },
	ghost: { color: '--model-acrylic', finish: 'glass' },
	collar: { color: '--model-orange', finish: 'matte', preserveColor: true },
	gangway: { color: '--model-cork', finish: 'matte', preserveColor: true },
	port: { color: '--model-blue', finish: 'matte', preserveColor: true },
	rejected: { color: '--model-red', finish: 'matte', preserveColor: true }
} as const satisfies SurfaceAssignment;

/** Paints the module-study object: its slots get their surfaces and growth cells stay faint. */
export function projectModuleStudyParts(object: PlaceableObject): Drawable[] {
	const opacity = new Map(
		object.parts.flatMap(({ id, slot }) => {
			if (slot === 'ghost') return [[id, defaults.moduleGhostOpacity] as const];
			if (slot === 'plinth') return [[id, defaults.sectionFillOpacity] as const];
			return [];
		})
	);
	return resolveSurfaces(object, moduleStudySurfaces).map((part) => {
		const fillAlpha = opacity.get(part.id);
		return fillAlpha === undefined ? part : { ...part, fillAlpha };
	});
}

/** Draws the exposed boundary of adjacent empty spatial cells as a faint hairline. */
export function projectSpatialModuleGrowth(strokeSegments: readonly number[]): Drawable {
	const color = '--ink-3';
	return {
		id: 'module-study-growth',
		shape: { kind: 'mesh', positions: [], indices: [] },
		color,
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: {
			color,
			width: spatialDefaults.memberStrokePx,
			opacity: spatialDefaults.ghostStrokeOpacity,
			hidden: /* Exact arithmetic: no strokes behind a body. */ 0
		}
	};
}

const guideColor = '--blueprint';

/** The grid guide of the module study as faint lines (GRID-8): packed XYZ endpoint pairs in
 * meters, drawn without fill and without the lines hidden behind bodies. */
export function projectModuleGuide(
	strokeSegments: readonly number[],
	detail?: 'spatial'
): Drawable {
	return {
		id: 'module-study-guide',
		shape: { kind: 'mesh', positions: [], indices: [] },
		color: guideColor,
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: {
			color: guideColor,
			width: detail === 'spatial' ? spatialDefaults.guideStrokePx : defaults.moduleGuideStrokePx,
			opacity: detail === 'spatial' ? spatialDefaults.guideOpacity : defaults.moduleGuideOpacity,
			hidden: defaults.moduleGuideHiddenOpacity
		}
	};
}
