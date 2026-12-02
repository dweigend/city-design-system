import { measureRiver } from '$lib/domain/river-metrics';
import { Valley, type ValleyCatchment } from '$lib/domain/valley';
import { createValleyProjector, readValleyKpis } from '$lib/scene/valley-projection';
import type { Frame } from '../_inspector/types';
import { riverReadings, type ValleyRequest } from './descriptor';

export type ValleyTiming = { generationMs: number; projectionMs: number };
export type TimedFrame = Frame & { telemetry: ValleyTiming & { triangles: number } };

export function createValleyJob() {
	const project = createValleyProjector();
	let prepared:
		{ seed: number; sinuosity: number; relief: number; catchment: ValleyCatchment } | undefined;

	return function build(input: ValleyRequest) {
		const { seed, sinuosity, relief, runoff } = input;
		const start = performance.now();
		if (prepared?.seed !== seed || prepared.sinuosity !== sinuosity || prepared.relief !== relief) {
			prepared = {
				seed,
				sinuosity,
				relief,
				catchment: Valley.createCatchment({ seed, parameters: { sinuosity, relief } })
			};
		}
		const valley = prepared.catchment.create(runoff);
		const generated = performance.now();
		const projection = project(valley);
		const projected = performance.now();
		const { course } = valley;
		const metrics = measureRiver({ ...course, xy: projection.reach }, course.xy);
		const kpis = readValleyKpis(projection);
		return {
			kind: 'frame' as const,
			input,
			drawables: projection.drawables,
			readings: [
				{ id: 'relief', label: 'Relief', value: kpis.reliefM, unit: 'm', precision: 0 },
				{
					id: 'water-share',
					label: 'Water share',
					value: kpis.waterShare * 100,
					unit: '%',
					precision: 1
				},
				{
					id: 'lake-area',
					label: 'Lake area',
					value: kpis.lakeArea / 1e6,
					unit: 'km²',
					precision: 2
				},
				{ id: 'sinuosity', label: 'Measured sinuosity', value: metrics.sinuosity, precision: 3 },
				{
					id: 'river-length',
					label: 'River length',
					value: metrics.riverLength / 1000,
					unit: 'km',
					precision: 3
				},
				{ ...riverReadings.valleyLength, value: metrics.valleyLength / 1000 },
				{ ...riverReadings.wetWidth, value: metrics.wetWidth }
			],
			telemetry: {
				generationMs: generated - start,
				projectionMs: projected - generated
			}
		};
	};
}
