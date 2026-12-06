import { defaults } from '../../../config/structure-projection';
import type { Drawable, Surface } from '../surface';

const nominalColors = [
	'--height-low',
	'--structure-use-low',
	'--structure-use-mid',
	'--structure-use-high',
	'--structure-use-limit'
] as const;

const utilizationColors = [
	...nominalColors,
	'--structure-use-overload',
	'--structure-use-overload-high',
	'--structure-use-overload-severe'
] as const;

/** Fixed warm steps through 100%, then three rose overload bands. */
export function utilizationBand(ratio: number | null) {
	if (ratio === null) return undefined;
	if (ratio <= 1) return Math.round(ratio * (nominalColors.length - 1));
	const [high, severe] = defaults.utilizationOverloadRatios;
	return nominalColors.length + Number(ratio >= high) + Number(ratio >= severe);
}

const axialColors = {
	tension: '--ana-zug',
	compression: '--ana-druck',
	unloaded: '--ink-3'
} as const;

/** The axial sign, or the absence of an estimated force. */
export type AxialBand = keyof typeof axialColors;

export function memberAppearance(
	primary: boolean,
	band?: number | AxialBand
): Pick<Drawable, 'stroke'> & Surface {
	const utilization = typeof band === 'number' ? utilizationColors[band] : undefined;
	const token = typeof band === 'string' ? axialColors[band] : utilization;
	const roleWidth = primary ? defaults.primaryStrokePx : defaults.secondaryStrokePx;
	const color = token ?? (primary ? '--ink' : '--ink-3');
	return {
		color,
		finish: 'matte',
		surfaceRole: 'structure',
		flat: true,
		stroke: {
			color,
			width: utilization ? defaults.analysisStrokePx : roleWidth,
			opacity: primary || (token && band !== 'unloaded') ? 1 : defaults.secondaryOpacity,
			// At the back of the frame, neutral strokes lose the same share used for rank.
			recede: token ? 0 : 1 - defaults.secondaryOpacity
		}
	};
}

/** The force and bearing slots used on the standalone frame. */
export const markerSurfaces = {
	'pinned-support': { color: '--ink-2', finish: 'matte', surfaceRole: 'structure', flat: true },
	'fixed-support': { color: '--ink', finish: 'matte', surfaceRole: 'structure', flat: true },
	load: { color: '--ink-2', finish: 'matte', surfaceRole: 'diagnostic', flat: true },
	reaction: { color: '--blueprint', finish: 'matte', surfaceRole: 'diagnostic', flat: true }
} as const satisfies Record<string, Surface>;
