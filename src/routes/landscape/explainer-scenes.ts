import type { Vec2 } from '$lib/core/geometry';
import { resolveInput } from '$lib/core/params';
import { Valley } from '$lib/domain/valley';
import { projectValley, projectValleyWindow } from '$lib/scene/valley-projection';
import type { ExplainerScenes } from '../_explainers/types';
import { inputs } from './presets/4-side-lake';

/** Along-valley length and width, in meters, of the block cut for the third explainer. */
const stripWindowM = { length: 1600, width: 1200 } as const;
const waterParts: ReadonlySet<string> = new Set(['river', 'river-cut']);

function once<T>(build: () => T) {
	let value: { built: T } | undefined;
	return () => (value ??= { built: build() }).built;
}

function courseCenter(xy: readonly number[]): Vec2 {
	const middle = Math.floor(xy.length / 4) * 2;
	return [xy[middle], xy[middle + 1]];
}

/** Builds the three landscape scenes from one valley: the side-lake preset of the hero at its
 * default inputs, shown as its ground alone, its water in plan and a metric block around the
 * outlet of its first lake. */
export function createLandscapeScenes() {
	const readValley = once(() => {
		const { seed, sinuosity, relief, runoff } = resolveInput(inputs, {});
		return Valley.createCatchment({ seed, parameters: { sinuosity, relief } }).create(runoff);
	});
	const readRegion = once(() => projectValley(readValley()));
	return {
		ground: () => ({
			layers: { ground: readRegion().drawables.filter(({ id }) => !waterParts.has(id)) }
		}),
		// The network lies on its ground: in plan the contours show why the water runs there.
		water: () => ({ layers: { water: readRegion().drawables } }),
		strip: () => {
			const valley = readValley();
			const lake = valley.lakes.at(0);
			const strip = projectValleyWindow(
				valley,
				{
					origin: lake?.outlet ?? courseCenter(valley.course.xy),
					bearing: valley.course.bearing,
					...stripWindowM
				},
				readRegion().autoHeightScale
			);
			return { layers: { strip: strip.drawables } };
		}
	} satisfies ExplainerScenes;
}
