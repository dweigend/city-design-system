import { defaults } from '../../config/supply-loop';
import {
	createScore,
	type CycleTrackSpec,
	type FlowTrackSpec
} from '../../lib/domain/motion-score';
import { projectFlowRun, type MotionBinding } from '../../lib/scene/motion-projection';
import type { Drawable } from '../../lib/scene/surface';
import type { BaseCity } from '../_base-city/base-city';
import { dayCurves } from './day-curves';
import type { SupplyKind, SupplySystem } from './network';
import { battery, rainfall, roofPlates, soakGroups, tones, waterworks } from './parts';
import { conduit, readSystems, train, type SupplyLayer } from './systems';

export type { SupplyLayer };

const cycle = (id: keyof typeof dayCurves, label: string, laps?: number): CycleTrackSpec => ({
	id,
	kind: 'cycle',
	label,
	curve: dayCurves[id],
	...(laps === undefined ? {} : { laps })
});

/** Everything the chosen systems put on the city, before it is scored, drawn and bound. */
function readParts(base: BaseCity, systems: readonly SupplySystem[]) {
	const water = systems.find(({ kind }) => kind === 'water');
	const power = systems.find(({ kind }) => kind === 'power');
	const roofs = roofPlates(base).filter(({ id }) =>
		id.startsWith('roof/planted') ? water : power
	);
	return {
		water,
		power,
		roofs,
		conduits: systems.flatMap(({ kind, branches }) =>
			branches.map((branch) => ({ kind, ...conduit(base, kind, branch) }))
		),
		rain: water ? rainfall(base) : { runs: [], tracks: [] },
		works: water && waterworks(base, water.site),
		cell: power && battery(base, power.site),
		/** Stems of the planted roof groups that are on show, `roof/planted/<group>`. */
		planted: [...new Set(roofs.flatMap(({ id }) => id.match(/^roof\/planted\/\d+/) ?? []))],
		hasSolar: roofs.some(({ id }) => id.startsWith('roof/solar'))
	};
}

type Parts = ReturnType<typeof readParts>;

function readTracks({ works, conduits, rain }: Parts): (CycleTrackSpec | FlowTrackSpec)[] {
	const soak = Array.from({ length: soakGroups }, (_, group): CycleTrackSpec => ({
		id: `soak/${group}`,
		kind: 'cycle',
		label: 'Planted roofs',
		curve: dayCurves.soak,
		offset: -group * defaults.supplySoakStaggerShare
	}));
	const drain: FlowTrackSpec[] = works
		? [
				{
					id: 'drain',
					kind: 'flow',
					label: 'Drain',
					run: works.drain,
					train: train.forward,
					laps: defaults.supplyPulseLaps * 2,
					gain: 'valve'
				}
			]
		: [];
	return [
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
		cycle('breath', 'Breath', defaults.supplyBreathLaps),
		...drain,
		...conduits.flatMap(({ tracks }) => tracks),
		...rain.tracks
	];
}

function readDrawables(
	{ works, cell, roofs, conduits, rain }: Parts,
	kind: SupplyKind
): Drawable[] {
	const widthM = defaults.supplyConduitWidthM;
	const water = kind === 'water';
	return [
		...((water ? works : cell)?.drawables ?? []),
		...roofs.filter(({ id }) => id.startsWith('roof/planted') === water),
		...(water && works ? projectFlowRun(works.drain, { color: tones.water.rest, widthM }) : []),
		...conduits
			.filter((conduit) => conduit.kind === kind)
			.flatMap(({ run }) => projectFlowRun(run, { color: tones[kind].rest, widthM })),
		...(water
			? rain.runs.flatMap((run) =>
					projectFlowRun(run, { color: tones.water.rest, widthM: widthM / 2 })
				)
			: [])
	];
}

function storeBindings({ works, cell, power, hasSolar }: Parts): MotionBinding[] {
	const water: MotionBinding[] = works
		? [
				{ channel: 'fill', track: 'basin', target: 'basin/water', pivotM: works.pivotM },
				{ channel: 'flow', track: 'drain', token: tones.water.lit },
				{ channel: 'fill', track: 'cistern', target: 'cistern/water', pivotM: works.pivotM }
			]
		: [];
	const solar: MotionBinding[] =
		power && hasSolar
			? [{ channel: 'glow', track: 'sun', target: 'roof/solar', token: tones.power.lit }]
			: [];
	const charge: MotionBinding[] = cell
		? [
				{ channel: 'fill', track: 'charge', target: 'battery/charge', pivotM: cell.pivotM },
				{
					channel: 'glow',
					track: 'breath',
					target: 'battery/charge',
					token: '--model-glow',
					amount: defaults.supplyBreathGlow
				}
			]
		: [];
	return [...water, ...solar, ...charge];
}

function readBindings(parts: Parts): MotionBinding[] {
	return [
		...parts.planted.map((target): MotionBinding => ({
			channel: 'glow',
			track: `soak/${target.split('/')[2]}`,
			target,
			token: tones.water.store
		})),
		...storeBindings(parts),
		...parts.conduits.flatMap(({ kind, tracks }) =>
			tracks.map(({ id }): MotionBinding => ({
				channel: 'flow',
				track: id,
				token: tones[kind].lit
			}))
		),
		...parts.rain.tracks.map(({ id }): MotionBinding => ({
			channel: 'flow',
			track: id,
			token: tones.water.lit,
			rest: 'hidden'
		}))
	];
}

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

/**
 * Lays a day of water and power over the base city as one looping score. Rain soaks the planted
 * roofs and runs down risers and along the lanes into a basin; a valve drains the basin into the
 * cistern that supplies every house in the evening. The sun lights the solar roofs, their power
 * charges a battery, and the battery feeds the houses at night. The city's own drawables are not
 * part of the result: the page shows it over them.
 */
export function buildSupplyLoop(base: BaseCity) {
	const { systems, landmarks } = readSystems(base);
	const parts = readParts(base, systems);
	const score = createScore({
		durationS: defaults.supplyDayS,
		stillShare: defaults.supplyStillShare,
		tracks: readTracks(parts)
	});
	const water = readDrawables(parts, 'water');
	const power = readDrawables(parts, 'power');
	const drawables = [...water, ...power];
	const hidden = drawables.map((part) => ({ ...part, visible: false }));
	const partsBySystem = {
		water: new Set(water.map(({ id }) => id)),
		power: new Set(power.map(({ id }) => id))
	};
	return {
		score,
		drawables,
		bindings: readBindings(parts),
		lanes: systems.flatMap(({ kind }) => lanesOf[kind].map((lane) => ({ ...lane, kind }))),
		systems,
		landmarks,
		/** Styles the projected parts while retaining the complete score and stage geometry. */
		presentParts(parts: readonly Drawable[], layer: SupplyLayer) {
			return layer === 'all'
				? parts
				: parts.map((part, index) => (partsBySystem[layer].has(part.id) ? part : hidden[index]));
		}
	};
}

/** A day of supply on one base city: its score, parts, bindings and timeline lanes. */
export type SupplyLoop = ReturnType<typeof buildSupplyLoop>;
