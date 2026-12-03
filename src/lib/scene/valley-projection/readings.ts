import { defaults } from '../../../config/valley-projection';
import type { PlaceableObject } from '../../core/object';
import { measureRiver } from '../../domain/river-metrics';
import type { Valley } from '../../domain/valley';

const {
	valleyMeterReadingDigits,
	valleyWaterShareReadingDigits,
	valleyLakeAreaReadingDigits,
	valleyRiverReadingDigits
} = defaults;

const percentPerRatio = /* Exact arithmetic: one whole contains 100 percent. */ 100;
const metersPerKilometer = /* Exact arithmetic: one kilometer is 1,000 meters. */ 1000;
const squareMetersPerSquareKilometer = metersPerKilometer * metersPerKilometer;

type ProjectedValley = {
	readonly object: Pick<PlaceableObject, 'footprint'>;
	readonly reliefRange: Readonly<{ lowestM: number; highestM: number }>;
	readonly waterArea: Readonly<{ totalM2: number; lakeM2: number }>;
	readonly reach: Valley['course']['xy'];
};

/** Reads true-height relief and planimetric water coverage for the displayed window.
 * Lake area is in square meters. This uses the existing raster extrema and clipped water faces. */
export function readValleyKpis(projection: Omit<ProjectedValley, 'reach'>) {
	const {
		reliefRange,
		waterArea,
		object: { footprint }
	} = projection;
	return {
		...reliefRange,
		reliefM: reliefRange.highestM - reliefRange.lowestM,
		waterShare: waterArea.totalM2 / (footprint.width * footprint.depth),
		lakeArea: waterArea.lakeM2
	};
}

/** Reports true-meter and planimetric readings for the displayed river window. */
export function readValleyReadings(valley: Valley, projection: ProjectedValley) {
	const { course } = valley;
	const metrics = measureRiver({ ...course, xy: projection.reach }, course.xy);
	const kpis = readValleyKpis(projection);
	return [
		{
			id: 'relief',
			label: 'Relief',
			value: kpis.reliefM,
			unit: 'm',
			precision: valleyMeterReadingDigits
		},
		{
			id: 'water-share',
			label: 'Water share',
			value: kpis.waterShare * percentPerRatio,
			unit: '%',
			precision: valleyWaterShareReadingDigits
		},
		{
			id: 'lake-area',
			label: 'Lake area',
			value: kpis.lakeArea / squareMetersPerSquareKilometer,
			unit: 'km²',
			precision: valleyLakeAreaReadingDigits
		},
		{
			id: 'sinuosity',
			label: 'Measured sinuosity',
			value: metrics.sinuosity,
			precision: valleyRiverReadingDigits
		},
		{
			id: 'river-length',
			label: 'River length',
			value: metrics.riverLength / metersPerKilometer,
			unit: 'km',
			precision: valleyRiverReadingDigits
		},
		{
			id: 'valley-length',
			label: 'Valley length',
			value: metrics.valleyLength / metersPerKilometer,
			unit: 'km',
			precision: valleyRiverReadingDigits
		},
		{
			id: 'median-river-width',
			label: 'Median river width',
			value: metrics.wetWidth,
			unit: 'm',
			precision: valleyMeterReadingDigits
		}
	];
}
