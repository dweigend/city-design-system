import type { PlaceableObject } from '../../core/object';
import { defaults, moduleSectionPalette } from '../../../config/architecture-study';
import { resolveSurfaces, type Drawable, type Surface, type SurfaceAssignment } from '../surface';

/** The finishes an external stair can wear: pink path color by default (COLOR-3), or a dark or
 * ochre model finish when a specimen sits beside its reference in model mode (#212). */
export type ExternalStairTone = 'path' | 'ink' | 'ochre';

const edge = {
	color: moduleSectionPalette.edge,
	width: defaults.sectionStrokePx,
	opacity: defaults.sectionStrokeOpacity,
	hidden: /* Exact arithmetic: an occluded edge has zero opacity. */ 0
} as const;

const matte = (color: Surface['color']): Surface => ({
	color,
	finish: 'matte',
	preserveColor: true,
	stroke: edge
});

/** Slot surfaces of the external stair per tone: treads and landings, plinth and rail. */
export const externalStairSurfaces = {
	path: {
		stairs: matte('--model-pink'),
		'stair-plinth': matte('--model-pink'),
		'stair-rail': matte('--model-ink')
	},
	ink: {
		stairs: matte('--model-ink'),
		'stair-plinth': matte('--model-ink'),
		'stair-rail': matte('--model-ink')
	},
	ochre: {
		stairs: matte('--model-cork'),
		'stair-plinth': matte('--model-cork'),
		'stair-rail': matte('--model-ink')
	}
} as const satisfies Readonly<Record<ExternalStairTone, SurfaceAssignment>>;

/** Paints an external stair object in the chosen tone. */
export function projectExternalStair(
	object: PlaceableObject,
	tone: ExternalStairTone = 'path'
): Drawable[] {
	return resolveSurfaces(object, externalStairSurfaces[tone]);
}
