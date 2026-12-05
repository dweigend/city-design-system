import { defaults, moduleSectionPalette } from '../../../../config/architecture-study';
import type { Drawable } from '../../../../lib/scene/surface';
import type { SpecimenPiece, StudySpecimen } from './specimen';

const edge = {
	color: moduleSectionPalette.edge,
	width: defaults.sectionStrokePx,
	opacity: defaults.sectionStrokeOpacity,
	hidden: /* Exact arithmetic: an occluded edge has zero opacity. */ 0
} as const;

const glassAlpha = 0.35;

function projectPiece({ id, polygon, base, top, tone, glass }: SpecimenPiece): Drawable {
	return {
		id: `piece/${id}`,
		shape: { kind: 'prism', polygon: polygon.map(([x, y]) => [x, y]), base, top },
		color: tone,
		finish: glass ? 'glass' : 'matte',
		preserveColor: true,
		stroke: edge,
		...(glass && { fillAlpha: glassAlpha })
	};
}

/** Paints each toned module body in its model finish and adds the specimen's free pieces. */
export function finishSpecimenDrawables(
	drawables: readonly Drawable[],
	{ tones, pieces }: StudySpecimen
): Drawable[] {
	const toned = drawables.map((part) => {
		const module = part.id.startsWith('module/') ? part.id.slice('module/'.length) : undefined;
		const tone = module && tones?.[module];
		return tone ? { ...part, color: tone } : part;
	});
	return [...toned, ...(pieces ?? []).map(projectPiece)];
}
