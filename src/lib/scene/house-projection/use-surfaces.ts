import type { StoreyProgram } from '../../domain/cell-space';
import type { Drawable, Surface } from '../surface';

export const houseUseColors = Object.freeze({
	public: '--house-public',
	workshop: '--cat-living',
	office: '--cat-mobility',
	housing: '--body-living',
	'city-farm': '--cat-nature',
	greenhouse: '--cat-foliage'
} as const satisfies Record<StoreyProgram['use'], Surface['color']>);

/** Applies the house function palette using the existing drawable geometry. */
export function paintHouseUse(drawable: Drawable): Drawable {
	return drawable.useColor
		? {
				...drawable,
				color: drawable.useColor,
				preserveColor: true,
				fillAlpha: /* Exact arithmetic: unity alpha keeps the stage's display treatment. */ 1,
				finish: 'matte',
				hatch: undefined,
				occlude: undefined,
				grain: undefined,
				opacity: undefined
			}
		: drawable;
}
