/** Module: Defines the shared grain and pencil appearance of model material objects. */
import { defaults } from '../../../config/material-drawing';

/** Studio material grain (MAT-8): lightness swing (Oklab L) and primary cell size (m). */
export const modelGrain = Object.freeze({
	cork: Object.freeze({ amount: defaults.corkGrainLightness, cellM: defaults.corkGrainCellM }),
	card: Object.freeze({ amount: defaults.cardGrainLightness, cellM: defaults.grainCellM }),
	plaster: Object.freeze({
		amount: defaults.plasterGrainLightness,
		cellM: defaults.plasterGrainCellM
	}),
	terrazzo: Object.freeze({
		amount: defaults.terrazzoGrainLightness,
		cellM: defaults.terrazzoGrainCellM
	}),
	frost: Object.freeze({ amount: defaults.frostGrainLightness, cellM: defaults.grainCellM })
});

/** Least Oklab distance of a model tone from every flow colour (MAT-11). */
export const functionColourDistance = defaults.functionColourDistance;

/** Least Oklab lightness step between neighbouring sediment bands of a cut, in both themes. */
export const sedimentLightnessGap = defaults.sedimentLightnessGap;

/** Hatch strength and joint-line width (CSS px) and opacity of the pencil level. */
export const pencilStroke = Object.freeze({
	hatch: defaults.pencilHatchRatio,
	width: defaults.pencilStrokeWidthPx,
	opacity: defaults.pencilStrokeOpacityRatio
});
