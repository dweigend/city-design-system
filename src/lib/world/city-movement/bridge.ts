import { interpolation, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readRibbonRim } from '../../core/mesh';
import { accessDeckThicknessM, type MovementNode } from '../../domain/movement-network';
import type { CitySite, CityTerrainSampler } from '../city-site';
import { defaults } from '../../../config/city-movement';
import { link, type Link } from './links';
import { readSurfaceBound, type TerrainSurfaceBound } from './terrain-bound';
import { bridgeClears } from './bridge-clearance';

function run(a: Vec3, b: Vec3) {
	return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function deckSegments(deck: readonly Vec3[]) {
	let total = 0;
	return deck.slice(1).map((end, i) => {
		const start = deck[i];
		const length = run(start, end);
		const from = total;
		total += length;
		return { start, end, length, from, to: total };
	});
}

function rampShare(at: number, length: number, ramp: number) {
	return Math.min(1, at / ramp, (length - at) / ramp);
}

function levelDeck(path: readonly Vec3[], rampM: number) {
	const segments = deckSegments(path);
	const length = required(segments.at(-1), 'bridge deck length').to;
	const ramp = Math.min(rampM, length / 2);
	const last = required(path.at(-1), 'bridge landing');
	return [
		{ point: path[0], at: /* Exact arithmetic: initial chainage. */ 0 },
		...segments.flatMap(({ start, end, length: runM, from, to }) =>
			[...new Set([ramp, length - ramp])]
				.filter((at) => at > from && at < to)
				.concat(to)
				.map((at) => {
					const [x, y] = at === to ? end : interpolation(start, end, (at - from) / runM);
					const z = path[0][2] + ((last[2] - path[0][2]) * at) / length;
					return { point: [x, y, z] as Vec3, at };
				})
		)
	];
}

function requiredDeckTop(sample: ReturnType<CityTerrainSampler>, seat: number) {
	const bed =
		sample.height + accessDeckThicknessM * seat - defaults.bridgeSeatToleranceM * (1 - seat);
	const water = sample.waterHeight;
	return water === undefined
		? bed
		: Math.max(bed, water + accessDeckThicknessM + defaults.bridgeFreeboardM);
}

function raisedBridgeProfiles(path: readonly Vec3[], sampleGround: CityTerrainSampler) {
	if (path.slice(1).some((end, i) => run(path[i], end) <= 0)) return undefined;
	const profile = levelDeck(path, defaults.bridgeRampLengthM);
	const length = required(profile.at(-1), 'bridge deck end').at;
	const ramp = Math.min(defaults.bridgeRampLengthM, length / 2);
	const deck = profile.map(({ point }) => point);
	const width = defaults.bridgeWidthM;
	const step = defaults.bridgeProbeStepM;
	const rims = deck.map((_, i) => readRibbonRim(deck, i, width, accessDeckThicknessM));
	let rise = 0;
	for (const [i, right] of rims.slice(1).entries()) {
		const left = rims[i];
		const rows = Math.ceil(Math.max(run(left[0], right[0]), run(left[1], right[1])) / step);
		for (let row = 0; row <= rows; row++) {
			const t = row / rows;
			const a = interpolation(left[0], right[0], t);
			const b = interpolation(left[1], right[1], t);
			const columns = Math.max(1, Math.ceil(run(a, b) / step));
			const at =
				row === rows ? profile[i + 1].at : profile[i].at + (profile[i + 1].at - profile[i].at) * t;
			const share = rampShare(at, length, ramp);
			const seat = rampShare(at, length, defaults.bridgeAbutmentLengthM);
			for (let col = 0; col <= columns; col++) {
				const [x, y, z] = interpolation(a, b, col / columns);
				const needed = requiredDeckTop(sampleGround(x, y), seat) - z;
				if (needed <= 0) continue;
				if (share <= 0 || !Number.isFinite(needed)) return undefined;
				rise = Math.max(rise, needed / share);
			}
		}
	}
	const endZ = required(path.at(-1), 'bridge landing')[2];
	const baseGrade = Math.abs(endZ - path[0][2]) / length;
	const maximumRise = (defaults.bridgeMaximumGradeRatio - baseGrade) * ramp;
	const allowedRise = maximumRise - length * Number.EPSILON;
	const lifts = new Set([
		rise,
		Math.min(allowedRise, rise + defaults.bridgeClearanceReserveM),
		allowedRise
	]);
	return {
		length,
		profiles: [...lifts]
			.filter((lift) => lift >= rise)
			.map((lift) =>
				profile.map(({ point: [x, y, z], at }) => ({
					point: [x, y, z + lift * rampShare(at, length, ramp)] as Vec3,
					at
				}))
			)
	};
}

function gradeFits(deck: readonly Vec3[]) {
	return deck
		.slice(1)
		.every(
			(end, i) =>
				Math.abs(end[2] - deck[i][2]) <= run(deck[i], end) * defaults.bridgeMaximumGradeRatio
		);
}

function clearBridge(
	path: readonly Vec3[],
	sampleGround: CityTerrainSampler,
	surfaceUpperM: TerrainSurfaceBound
) {
	const survey = raisedBridgeProfiles(path, sampleGround);
	if (!survey) return undefined;
	for (const profile of survey.profiles) {
		const deck = profile.map(({ point }) => point);
		if (gradeFits(deck) && bridgeClears(profile, survey.length, sampleGround, surfaceUpperM))
			return deck;
	}
	return undefined;
}

function bridgeBearings(
	deck: readonly Vec3[],
	sampleGround: CityTerrainSampler
): NonNullable<Link['supports']> {
	const segments = deckSegments(deck);
	const length = required(segments.at(-1), 'bridge deck length').to;
	const count = Math.ceil(length / defaults.bridgePierIntervalM);
	const supports: NonNullable<Link['supports']>[number][] = [];
	for (let i = 0; i < count; i++) {
		const chainage = (length * (i + 0.5)) / count;
		const {
			start,
			end,
			from,
			length: runM
		} = required(
			segments.find(({ to }) => to >= chainage),
			'bridge bearing span'
		);
		const top = interpolation(start, end, (chainage - from) / runM);
		const [x, y, z] = top;
		const { height } = sampleGround(x, y);
		if (height < z - accessDeckThicknessM) supports.push({ base: [x, y, height], top });
	}
	return supports;
}

function shareCenterProbe(sample: CityTerrainSampler): CityTerrainSampler {
	let lastX = NaN;
	let lastY = NaN;
	let reading: ReturnType<CityTerrainSampler>;
	return (x, y) => {
		if (x !== lastX || y !== lastY) {
			reading = sample(x, y);
			lastX = x;
			lastY = y;
		}
		return reading;
	};
}

/** Profiles a bridge between fixed landing nodes. Returns undefined if the full deck and
 * its abutments cannot be certified against the surface bound within the maximum grade. */
export function createCityBridge(
	id: string,
	from: MovementNode,
	to: MovementNode,
	via: readonly Vec3[],
	site: Pick<CitySite, 'sampleGround' | 'readSurfaceUpperM' | 'valley'>
) {
	// A refined patch often uses its dry-bank probe as its only span probe too.
	const ground =
		site.valley && !site.readSurfaceUpperM
			? { valley: site.valley, sampleGround: shareCenterProbe(site.sampleGround) }
			: site;
	const { sampleGround } = ground;
	const surfaceUpperM = readSurfaceBound(ground);
	if (!surfaceUpperM) return undefined;
	const deck = clearBridge([from.position, ...via, to.position], sampleGround, surfaceUpperM);
	if (!deck) return undefined;
	return link(
		'bridge/' + id,
		'bridge',
		from,
		to,
		deck.slice(1, -1),
		bridgeBearings(deck, sampleGround)
	);
}
