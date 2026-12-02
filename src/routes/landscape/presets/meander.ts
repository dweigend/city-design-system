import { mesh } from '$lib/core/mesh';
import { measureRiver } from '$lib/domain/river-metrics';
import { channelPolygons, Valley, type ValleySettings } from '$lib/domain/valley';
import { landscape } from '$lib/scene/surface';

// Seed fixes the catchment, relief controls uplift and runoff affects channel width.
export default function meander(
	input: Readonly<{ seed: number } & ValleySettings>,
	onGenerated?: () => void
) {
	const { seed, ...parameters } = input;
	// Raise sinuosity from 1.15 to 1.28 and compare Measured sinuosity and River length.
	const valley = Valley.create({ seed, parameters });
	onGenerated?.();
	const channel = mesh();
	const trunk = valley.reaches.filter((reach) => reach.trunk);
	const cosine = Math.cos(valley.course.bearing);
	const sine = Math.sin(valley.course.bearing);
	for (const polygon of channelPolygons(trunk)) {
		// Align the downstream bearing with the horizontal axis of the plan.
		const positions = polygon.flatMap(([x, y, z]) => [
			x * cosine + y * sine,
			y * cosine - x * sine,
			z
		]);
		const indices: number[] = [];
		// Each channel strip or cap is convex and can be filled with a triangle fan.
		for (let i = 1; i < polygon.length - 1; i++) indices.push(0, i, i + 1);
		channel.append({ kind: 'mesh', positions, indices });
	}
	const shape = channel.shape();
	const { sinuosity, riverLength } = measureRiver(valley.course);
	return {
		kind: 'frame',
		input,
		drawables: shape ? [{ id: 'meander', shape, ...landscape.water }] : [],
		readings: [
			{ id: 'sinuosity', label: 'Measured sinuosity', value: sinuosity, precision: 3 },
			{
				id: 'river-length',
				label: 'River length',
				value: riverLength / 1000,
				unit: 'km',
				precision: 3
			}
		]
	} as const;
}
