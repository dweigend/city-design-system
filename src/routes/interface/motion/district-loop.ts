import type { Vec2, Vec3 } from '../../../lib/core/geometry';
import { defineCurve } from '../../../lib/core/time-curve';
import { createFlowRun, createPulseTrain } from '../../../lib/domain/flow-run';
import { createScore, type FlowTrackSpec } from '../../../lib/domain/motion-score';
import { projectFlowRun, type MotionBinding } from '../../../lib/scene/motion-projection';
import type { Drawable } from '../../../lib/scene/surface';

type Token = Drawable['color'];

const water: Token = '--cat-health';
const energy: Token = '--cat-mobility';
const people: Token = '--cat-business';

function block(
	id: string,
	color: Token,
	[x, y]: Vec2,
	[width, depth]: Vec2,
	base: number,
	top: number
): Drawable {
	return {
		id,
		color,
		finish: 'matte',
		shape: {
			kind: 'box',
			center: [x, y, (base + top) / 2],
			size: [width, depth, top - base],
			rotation: 0
		}
	};
}

/** A plate, four posts and a cap that mark the full height of a store around its moving body. */
function gauge(id: string, [x, y]: Vec2, side: number, top: number): Drawable[] {
	const reach = side / 2 + 0.25;
	const posts = [
		[-reach, -reach],
		[reach, -reach],
		[reach, reach],
		[-reach, reach]
	].map(([dx, dy], index) =>
		block(`${id}/post/${index}`, '--model-grey', [x + dx, y + dy], [0.22, 0.22], 0.3, top)
	);
	return [
		block(`${id}/plate`, '--ground-stone', [x, y], [side + 1.4, side + 1.4], 0, 0.3),
		...posts,
		block(`${id}/cap`, '--model-grey', [x, y], [side + 0.9, side + 0.9], top, top + 0.2)
	];
}

const basinAt: Vec2 = [0, 5];
const cisternAt: Vec2 = [13.5, 5];
const batteryAt: Vec2 = [5, -10];
const stationAt: Vec2 = [15, -10];

const still: Drawable[] = [
	block('ground', '--paper-2', [-1, -1], [46, 28], -0.4, 0),
	block('house/body', '--model-white', [-14, 5], [10, 9], 0, 8),
	block('house/roof', '--cat-nature-2', [-14, 5], [10.4, 9.4], 8, 8.45),
	block('basin/plate', '--ground-stone', basinAt, [8.4, 7.4], 0, 0.3),
	block('basin/water', '--cat-health-2', basinAt, [7.4, 6.4], 0.3, 2),
	...gauge('cistern', cisternAt, 3, 6.6),
	block('cistern/water', '--cat-health-3', cisternAt, [3, 3], 0.3, 6.3),
	block('station/base', '--ground-stone', stationAt, [6, 4], 0, 0.4),
	block('station/cabinet', '--model-grey', stationAt, [5, 3], 0.4, 2.6),
	block('station/panel', '--model-roof', stationAt, [5.2, 3.2], 2.6, 2.85),
	...gauge('battery', batteryAt, 2.2, 4.6),
	block('battery/charge', '--cat-mobility-3', batteryAt, [2.2, 2.2], 0.3, 4.3),
	block('lift/mast', '--model-grey', [-8.3, 8], [0.3, 0.3], 0, 8.6),
	block('lift/cab', '--cat-business-3', [-7.4, 8], [1.5, 1.5], 0.1, 2.3)
];

const conduits = {
	gutter: [
		[-8.6, 5, 8.2],
		[-8.6, 5, 0.5],
		[-4.2, 5, 0.5]
	],
	drain: [
		[4.2, 5, 0.5],
		[11.3, 5, 0.5]
	],
	supply: [
		[13.5, 2.8, 0.5],
		[13.5, -3.5, 0.5],
		[-14, -3.5, 0.5],
		[-14, 0.3, 0.5]
	],
	power: [
		[12.2, -10, 1.3],
		[6.7, -10, 1.3]
	],
	feed: [
		[3.3, -10, 1.3],
		[-21, -10, 1.3],
		[-21, 5, 1.3],
		[-19.2, 5, 1.3]
	]
} satisfies Record<string, readonly Vec3[]>;

const runs = Object.fromEntries(
	Object.entries(conduits).map(([id, points]) => [
		id,
		createFlowRun({ id, points, segmentLengthM: 0.75 })
	])
) as Record<keyof typeof conduits, ReturnType<typeof createFlowRun>>;

/** Rain falls as short strokes above the roof and the basin, each on its own vertical run. */
const rainfall = (
	[
		[-17.5, 2.5, 8.6],
		[-14, 7.5, 8.6],
		[-10.5, 2.5, 8.6],
		[-17.5, 7.5, 8.6],
		[-14, 2.5, 8.6],
		[-10.5, 7.5, 8.6],
		[-2, 3.2, 2.2],
		[2, 6.8, 2.2],
		[2, 3.2, 2.2],
		[-2, 6.8, 2.2]
	] as const
).map(([x, y, foot], index) =>
	createFlowRun({
		id: `rainfall/${index}`,
		points: [
			[x, y, 15],
			[x, y, foot]
		],
		segmentLengthM: 0.7
	})
);

const raindrops = createPulseTrain({ spacingM: 4, lengthM: 1.8 });
// Neighboring strokes never fall in step (CITY-9).
const rainTracks: FlowTrackSpec[] = rainfall.map((run, index) => ({
	id: run.id,
	kind: 'flow',
	run,
	train: raindrops,
	laps: 30,
	offset: index * 0.37,
	gain: 'rain'
}));

const curves = {
	rain: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.06, value: 1, ease: 'out' },
		{ at: 0.3, value: 1, ease: 'hold' },
		{ at: 0.38, value: 0 }
	]),
	basin: defineCurve([
		{ at: 0, value: 0.1 },
		{ at: 0.06, value: 0.1, ease: 'hold' },
		{ at: 0.34, value: 1 },
		{ at: 0.44, value: 1, ease: 'hold' },
		{ at: 0.86, value: 0.1 }
	]),
	valve: defineCurve([
		{ at: 0.42, value: 0 },
		{ at: 0.46, value: 1 },
		{ at: 0.84, value: 1, ease: 'hold' },
		{ at: 0.88, value: 0 }
	]),
	cistern: defineCurve([
		{ at: 0, value: 0.55, ease: 'linear' },
		{ at: 0.44, value: 0.3, ease: 'linear' },
		{ at: 0.88, value: 1 }
	]),
	sun: defineCurve([
		{ at: 0, value: 1 },
		{ at: 0.5, value: 0 }
	]),
	charge: defineCurve([
		{ at: 0.1, value: 0.95 },
		{ at: 0.6, value: 0.2, ease: 'linear' }
	]),
	breath: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.5, value: 1 }
	]),
	lift: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.1, value: 0, ease: 'hold' },
		{ at: 0.4, value: 1 },
		{ at: 0.6, value: 1, ease: 'hold' },
		{ at: 0.9, value: 0 }
	])
};

const score = createScore({
	durationS: 24,
	stillShare: 0.5,
	tracks: [
		{ id: 'rain', kind: 'cycle', label: 'Rain', curve: curves.rain },
		{
			id: 'gutter',
			kind: 'flow',
			label: 'Gutter',
			run: runs.gutter,
			train: createPulseTrain({ spacingM: 3, lengthM: 1.6 }),
			laps: 18,
			gain: 'rain'
		},
		{ id: 'basin', kind: 'cycle', label: 'Basin', curve: curves.basin },
		{ id: 'valve', kind: 'cycle', label: 'Valve', curve: curves.valve },
		{
			id: 'drain',
			kind: 'flow',
			label: 'Drain',
			run: runs.drain,
			train: createPulseTrain({ spacingM: 4, lengthM: 2.4 }),
			laps: 12,
			gain: 'valve'
		},
		{ id: 'cistern', kind: 'cycle', label: 'Cistern', curve: curves.cistern },
		{
			id: 'supply',
			kind: 'flow',
			label: 'Supply',
			run: runs.supply,
			train: createPulseTrain({ spacingM: 7, lengthM: 3 }),
			laps: 8
		},
		{ id: 'sun', kind: 'cycle', label: 'Sun', curve: curves.sun },
		{
			id: 'power',
			kind: 'flow',
			label: 'Power',
			run: runs.power,
			train: createPulseTrain({ spacingM: 3, lengthM: 1.5 }),
			laps: 16,
			gain: 'sun'
		},
		{ id: 'charge', kind: 'cycle', label: 'Battery', curve: curves.charge },
		{ id: 'breath', kind: 'cycle', label: 'Breath', curve: curves.breath, laps: 8 },
		{
			id: 'feed',
			kind: 'flow',
			label: 'Feed',
			run: runs.feed,
			train: createPulseTrain({ spacingM: 5, lengthM: 2 }),
			laps: 12
		},
		{ id: 'lift', kind: 'cycle', label: 'Lift', curve: curves.lift, laps: 2 },
		...rainTracks
	]
});

const drawables: Drawable[] = [
	...still,
	...projectFlowRun(runs.gutter, { color: '--cat-health-1', widthM: 0.35 }),
	...projectFlowRun(runs.drain, { color: '--cat-health-1' }),
	...projectFlowRun(runs.supply, { color: '--cat-health-1' }),
	...projectFlowRun(runs.power, { color: '--cat-mobility-1', widthM: 0.45 }),
	...projectFlowRun(runs.feed, { color: '--cat-mobility-1', widthM: 0.45 }),
	...rainfall.flatMap((run) => projectFlowRun(run, { color: '--cat-health-2', widthM: 0.14 }))
];

const bindings: MotionBinding[] = [
	{ channel: 'glow', track: 'rain', target: 'house/roof', token: '--cat-health-3', amount: 0.7 },
	{ channel: 'flow', track: 'gutter', token: water, swell: 0.4 },
	{ channel: 'fill', track: 'basin', target: 'basin/water', pivotM: 0.3 },
	{ channel: 'flow', track: 'drain', token: water, swell: 0.5 },
	{ channel: 'fill', track: 'cistern', target: 'cistern/water', pivotM: 0.3 },
	{ channel: 'flow', track: 'supply', token: water, swell: 0.5 },
	{ channel: 'glow', track: 'sun', target: 'station/panel', token: energy },
	{ channel: 'flow', track: 'power', token: energy, swell: 0.5 },
	{ channel: 'fill', track: 'charge', target: 'battery/charge', pivotM: 0.3 },
	{
		channel: 'glow',
		track: 'breath',
		target: 'battery/charge',
		token: '--model-glow',
		amount: 0.5
	},
	{ channel: 'flow', track: 'feed', token: energy, swell: 0.5 },
	{ channel: 'lift', track: 'lift', target: 'lift/cab', distanceM: 5.7 },
	...rainTracks.map(({ id }): MotionBinding => ({
		channel: 'flow',
		track: id,
		token: water,
		rest: 'hidden'
	}))
];

/** The tracks shown as lanes of the timeline, in the order the water and the power travel. */
const lanes = [
	{ id: 'rain', tone: '--cat-health-3' },
	{ id: 'gutter', tone: water },
	{ id: 'basin', tone: '--cat-health-3' },
	{ id: 'drain', tone: water },
	{ id: 'cistern', tone: '--cat-health-3' },
	{ id: 'sun', tone: '--cat-mobility-3' },
	{ id: 'power', tone: energy },
	{ id: 'charge', tone: '--cat-mobility-3' },
	{ id: 'lift', tone: people }
] as const satisfies readonly { id: string; tone: Token }[];

/** One district as a looping score: rain fills a basin, a valve drains it into the cistern that
 * supplies the house, the sun charges a battery that feeds it, and a lift travels twice. */
export function buildDistrictLoop() {
	return { score, drawables, bindings, lanes };
}
