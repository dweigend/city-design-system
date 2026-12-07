import { defaults } from '../../config/supply-loop';
import {
	createScore,
	readScoreLane,
	type CycleTrackSpec,
	type Score
} from '../../lib/domain/motion-score';
import { dayCurves } from './day-curves';
import type { SupplyKind } from './network';
import { soakGroups, tones } from './parts';

const cycle = (id: keyof typeof dayCurves, label: string, laps?: number): CycleTrackSpec => ({
	id,
	kind: 'cycle',
	label,
	curve: dayCurves[id],
	...(laps === undefined ? {} : { laps })
});

const soak = Array.from({ length: soakGroups }, (_, group): CycleTrackSpec => ({
	id: `soak/${group}`,
	kind: 'cycle',
	label: 'Planted roofs',
	curve: dayCurves.soak,
	offset: -group * defaults.supplySoakStaggerShare
}));

/** The cycle tracks depend only on the day's schedule. */
export const supplyCycles = [
	cycle('rain', 'Rain'),
	...soak,
	cycle('runoff', 'Runoff'),
	cycle('basin', 'Basin'),
	cycle('valve', 'Valve'),
	cycle('cistern', 'Cistern'),
	cycle('demand', 'Water use'),
	cycle('sun', 'Sun'),
	cycle('charge', 'Battery'),
	cycle('night', 'Night use'),
	cycle('breath', 'Breath', defaults.supplyBreathLaps)
];

type Lane = Readonly<{ id: string; tone: `--${string}` }>;

/** The tracks shown as lanes of the timeline, in the order the water and the power travel. */
const lanesOf: Record<SupplyKind, readonly Lane[]> = {
	water: [
		{ id: 'rain', tone: tones.water.store },
		{ id: 'soak/0', tone: '--cat-nature-3' },
		{ id: 'basin', tone: tones.water.store },
		{ id: 'cistern', tone: tones.water.store }
	],
	power: [
		{ id: 'sun', tone: tones.power.store },
		{ id: 'charge', tone: tones.power.store }
	]
};

/** Lists the timeline lanes for the systems present in the view. */
export function readSupplyLanes(kinds: readonly SupplyKind[]) {
	return kinds.flatMap((kind) => lanesOf[kind].map((lane) => ({ ...lane, kind })));
}

/** Samples the score strips used by the transport controls. */
export function readSupplyTimeline(score: Score, lanes: ReturnType<typeof readSupplyLanes>) {
	return lanes.map(({ id, tone, kind }) => ({
		kind,
		id,
		tone,
		label: score.tracks.find((track) => track.id === id)?.label ?? id,
		values: readScoreLane(score, id, defaults.supplyLaneSamples)
	}));
}

const schedule = createScore({
	durationS: defaults.supplyDayS,
	stillShare: defaults.supplyStillShare,
	tracks: supplyCycles
});

/** The same schedule can be shown before the city's systems are ready. */
export const supplySchedule = readSupplyTimeline(schedule, readSupplyLanes(['water', 'power']));
