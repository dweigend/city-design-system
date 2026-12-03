import { defaults } from '../../config/supply-loop';
import type { Vec2 } from '../../lib/core/geometry';
import { createFlowRun, createPulseTrain } from '../../lib/domain/flow-run';
import type { FlowTrackSpec } from '../../lib/domain/motion-score';
import type { Drawable } from '../../lib/scene/surface';
import type { BaseCity } from '../_base-city/base-city';
import type { StoreSite, SupplyKind } from './network';

type Token = Drawable['color'];

/** Resting and lit tone of each system, and the tone of its store. */
export const tones = {
	water: { rest: '--cat-health-1', lit: '--cat-health', store: '--cat-health-3' },
	power: { rest: '--cat-mobility-1', lit: '--cat-mobility', store: '--cat-mobility-3' }
} as const satisfies Record<SupplyKind, Record<string, Token>>;

/** Planted roofs soak in this many groups, each a little after the one before (CITY-9). */
export const soakGroups = defaults.supplySoakGroups;

const { supplyPlateM: plate, supplyPostM: post, supplyStoreGapM: gap } = defaults;
const [basinW, basinD, basinH] = defaults.supplyBasinSizeM;
const [tankW, tankD, tankH] = defaults.supplyCisternSizeM;
const [batteryW, batteryD, batteryH] = defaults.supplyBatterySizeM;
const basinOffset = -(gap + basinW) / 2;
const tankOffset = (gap + tankW) / 2;
const basinPlate: Vec2 = [basinW + 4 * plate, basinD + 4 * plate];
const gaugePlate = (width: number, depth: number): Vec2 => [width + 4 * post, depth + 4 * post];
const plateRadius = ([width, depth]: Vec2, offset = 0) =>
	Math.hypot(Math.abs(offset) + width / 2, depth / 2);

/** Radius in meters enclosing the full footprint of each system's ground plates. */
export const storeRadius: Readonly<Record<SupplyKind, number>> = {
	water: Math.max(
		plateRadius(basinPlate, basinOffset),
		plateRadius(gaugePlate(tankW, tankD), tankOffset)
	),
	power: plateRadius(gaugePlate(batteryW, batteryD))
};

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
function gauge(id: string, [x, y]: Vec2, [width, depth]: Vec2, base: number, top: number) {
	const corners = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([u, v], index) =>
		block(
			`${id}/post/${index}`,
			'--model-grey',
			[x + (u * (width + post)) / 2, y + (v * (depth + post)) / 2],
			[post, post],
			base,
			top
		)
	);
	return [
		block(`${id}/plate`, '--ground-stone', [x, y], gaugePlate(width, depth), base - plate, base),
		...corners,
		block(
			`${id}/cap`,
			'--model-grey',
			[x, y],
			[width + 2 * post, depth + 2 * post],
			top,
			top + plate
		)
	];
}

/** Basin and cistern on either side of the point where the water main ends. */
export function waterworks(base: BaseCity, { ground }: StoreSite) {
	const [x, y, z] = base.toLocal(ground);
	const lift = defaults.supplyConduitLiftM;
	const floor = z + plate;
	const basin: Vec2 = [x + basinOffset, y];
	const tank: Vec2 = [x + tankOffset, y];
	const drain = createFlowRun({
		id: 'drain',
		points: [
			[basin[0] + basinW / 2, y, floor + lift],
			[tank[0] - tankW / 2, y, floor + lift]
		],
		segmentLengthM: gap / 2
	});
	return {
		drain,
		pivotM: floor,
		drawables: [
			block('basin/plate', '--ground-stone', basin, basinPlate, z, floor),
			block('basin/water', tones.water.store, basin, [basinW, basinD], floor, floor + basinH),
			...gauge('cistern', tank, [tankW, tankD], floor, floor + tankH),
			block('cistern/water', tones.water.store, tank, [tankW, tankD], floor, floor + tankH)
		]
	};
}

/** A battery whose charge stands inside a gauge at the end of the power main. */
export function battery(base: BaseCity, { ground }: StoreSite) {
	const [x, y, z] = base.toLocal(ground);
	const floor = z + plate;
	return {
		pivotM: floor,
		drawables: [
			...gauge('battery', [x, y], [batteryW, batteryD], floor, floor + batteryH),
			block(
				'battery/charge',
				tones.power.store,
				[x, y],
				[batteryW, batteryD],
				floor,
				floor + batteryH
			)
		]
	};
}

/** Every other house carries a planted roof; the rest carry solar roofs. */
export const isPlanted = (index: number) => index % 2 === 0;
const soakGroup = (index: number) => (index >> 1) % soakGroups;

/** A thin plate on every occupied roof cell: planted on every other house, solar on the rest. */
export function roofPlates(base: BaseCity) {
	return base.houses.flatMap(({ index, roofs }) =>
		roofs.map(({ outline, topZ }, cell): Drawable => ({
			id: isPlanted(index)
				? `roof/planted/${soakGroup(index)}/${index}/${cell}`
				: `roof/solar/${index}/${cell}`,
			color: isPlanted(index) ? '--cat-nature-2' : '--model-roof',
			finish: 'matte',
			shape: {
				kind: 'prism',
				polygon: outline,
				base: topZ,
				top: topZ + defaults.supplyRoofPlateM
			}
		}))
	);
}

/** One rain stroke above the front roof of every house, each on its own vertical run. */
export function rainfall(base: BaseCity) {
	const train = createPulseTrain({
		spacingM: defaults.supplyRainHeightM / 3,
		lengthM: defaults.supplyRainHeightM / 6
	});
	const runs = base.houses.map(({ index, front: { center, topZ } }) =>
		createFlowRun({
			id: `rainfall/${index}`,
			points: [
				[...center, topZ + defaults.supplyRoofPlateM + defaults.supplyRainHeightM],
				[...center, topZ + defaults.supplyRoofPlateM]
			],
			segmentLengthM: train.lengthM / 2
		})
	);
	// Neighboring strokes never fall in step (CITY-9).
	const tracks = runs.map((run, index): FlowTrackSpec => ({
		id: run.id,
		kind: 'flow',
		run,
		train,
		laps: defaults.supplyRainLaps,
		offset: index * defaults.supplyRainStaggerShare,
		gain: 'rain'
	}));
	return { runs, tracks };
}
