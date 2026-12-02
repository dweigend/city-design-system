import { measureRiver } from '../../lib/domain/river-metrics';
import { Valley, type ValleyCatchment, type ValleySettings } from '../../lib/domain/valley';
import { createValleyProjector, readValleyKpis } from '../../lib/scene/valley-projection';

export type ValleyRequest = Readonly<{ seed: number } & ValleySettings>;

export function createValleyJob() {
	const project = createValleyProjector();
	let prepared:
		{ seed: number; sinuosity: number; relief: number; catchment: ValleyCatchment } | undefined;

	return function build({ seed, sinuosity, relief, runoff }: ValleyRequest) {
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
		return {
			drawables: projection.drawables,
			footprint: projection.object.footprint,
			heightScale: projection.heightScale,
			triangleCount: projection.triangleCount,
			metrics: measureRiver({ ...course, xy: projection.reach }, course.xy),
			kpis: readValleyKpis(projection),
			generationMs: generated - start,
			projectionMs: projected - generated
		};
	};
}

export type ValleyFrame = ReturnType<ReturnType<typeof createValleyJob>>;
