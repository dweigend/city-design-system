import type { Vec2 } from '$lib/core/geometry';
import { required } from '$lib/core/invariant';
import { clipPolylineToSquare, distance, pointAt } from '$lib/core/polyline';
import { Valley } from '$lib/domain/valley';
import {
	projectDrainageGrid,
	projectValleyRelief,
	projectValleyWindow
} from '$lib/scene/valley-projection';
import { VALLEY_MEASUREMENT_PROTOCOL } from '$lib/world/valley-protocol';
import type { ExplainerScenes } from '../_explainers/types';

const seed = 7463;
const relief = 0.9;
const drainageSpacingM = 100;

// A sloping trough, with higher shoulders on both sides. The linked receivers use the solver.
const catchmentBedM = [
	[84, 66, 52, 35, 18, 30, 47, 64, 83],
	[89, 72, 54, 35, 22, 38, 56, 70, 89],
	[93, 79, 58, 46, 26, 42, 59, 76, 96],
	[96, 79, 61, 43, 30, 48, 64, 81, 102],
	[102, 86, 67, 40, 35, 49, 62, 86, 104],
	[107, 89, 71, 54, 40, 54, 66, 91, 108],
	[114, 94, 77, 61, 46, 56, 74, 94, 112],
	[118, 100, 84, 69, 54, 59, 81, 99, 116],
	[123, 108, 94, 76, 63, 70, 87, 107, 121]
] as const;

const sectionLengthM = 1750;
const sectionWidthM = 950;

function bendFrame(course: readonly number[]) {
	const { xy } = required(
		clipPolylineToSquare(course, VALLEY_MEASUREMENT_PROTOCOL.regionalWindowM),
		'river inside the regional window'
	);
	const points = Array.from({ length: xy.length / 2 }, (_, i) => pointAt(xy, i * 2));
	const stations = [0];
	for (let i = 1; i < points.length; i++)
		stations.push(stations[i - 1] + distance(points[i - 1], points[i]));

	// Measure the three-point curvature across the section, smoothing out receiver-grid turns.
	const radius = sectionLengthM / 2;
	let left = 0;
	let right = 0;
	let maximum = -Infinity;
	let frame: { origin: Vec2; bearing: number } | undefined;
	for (const [i, center] of points.entries()) {
		if (stations[i] < radius) continue;
		while (stations[i] - stations[left + 1] >= radius) left++;
		while (right < points.length && stations[right] - stations[i] < radius) right++;
		if (right === points.length) break;
		const a = points[left];
		const b = points[right];
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const curvature =
			Math.abs(dx * (center.y - a.y) - dy * (center.x - a.x)) /
			(distance(a, center) * distance(center, b) * distance(a, b));
		if (curvature > maximum) {
			maximum = curvature;
			frame = { origin: [center.x, center.y], bearing: Math.atan2(dy, dx) };
		}
	}
	return required(frame, 'river bend with a full section span');
}

/** Builds three independent experiments: uncarved relief, local runoff and a stratified bend. */
export function createLandscapeScenes() {
	return {
		ground: () => ({
			layers: {
				ground: projectValleyRelief(
					Valley.createRelief({ seed, parameters: { relief } }),
					{ origin: [2300, -1800], bearing: 0, length: 4600, width: 3400 },
					1.2
				)
			}
		}),
		water: () => ({
			layers: { receivers: projectDrainageGrid(catchmentBedM.flat(), drainageSpacingM) }
		}),
		strip: () => {
			const valley = Valley.create({ seed, parameters: { sinuosity: 1.28, relief: 0.2 } });
			const strip = projectValleyWindow(
				valley,
				{
					...bendFrame(valley.course.xy),
					length: sectionLengthM,
					width: sectionWidthM
				},
				4.5,
				{ stratified: true, cutDepthM: 50 }
			);
			return { layers: { strip: strip.drawables } };
		}
	} satisfies ExplainerScenes;
}
