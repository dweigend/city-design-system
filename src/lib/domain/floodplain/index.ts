/** Module: Reads point bars, gradual scroll relief, and oxbow fill from age. */
import { defaults } from '../../../config/floodplain';
import { readEase } from '../../core/time-curve';

/** Asymmetric bed height in meters, with positive offsets to the left of the channel. */
export function readChannelBed(
	water: number,
	depth: number,
	offset: number,
	curvatureWidth: number
) {
	const n = Math.min(1, Math.max(-1, offset));
	const skew = Math.max(
		-defaults.maxSkew,
		Math.min(defaults.maxSkew, -defaults.skewGain * curvatureWidth)
	);
	return water - depth * (1 - n * n) * (1 + skew * n);
}

/** Continuous point-bar elevation in meters. Visible scroll spacing is measured in cells. */
export function readPointBar(water: number, ageYears: number, spacingCells: number) {
	const age = Math.max(0, ageYears);
	const bar = defaults.barRiseM * readEase('smooth', age / defaults.barBuildYears);
	const spacing = readEase('smooth', spacingCells / defaults.scrollMinimumSpacingCells);
	const settled = readEase('smooth', age / (defaults.barBuildYears + defaults.scrollIntervalYears));
	return water + bar + settled * defaults.scrollRiseM * spacing + defaults.incisionMPerYear * age;
}

/** Frozen channel bed fills toward scar grade, with the neck filling before the loop center. */
export function readOxbowBed(
	cut: number,
	floodplain: number,
	ageYears: number,
	loopShare: number,
	depth: number
) {
	const duration =
		defaults.oxbowFillYears * (defaults.plugShare + (1 - defaults.plugShare) * loopShare);
	const scar = Math.min(defaults.scarDepthM, depth / 2);
	const target = Math.max(cut, floodplain - scar);
	return cut + (target - cut) * readEase('smooth', ageYears / duration);
}

/** Returns ordered original contacts truncated by erosion and adds the top of alluvium. */
export function readAlluvialContacts(
	contacts: readonly [number, number, number],
	cut: number,
	surface: number,
	ageYears: number
) {
	const erosion = Math.min(cut, surface);
	const cap = defaults.humusDepthM * readEase('smooth', ageYears / defaults.barBuildYears);
	return [
		Math.min(contacts[0], erosion),
		Math.min(contacts[1], erosion),
		erosion,
		Math.max(erosion, surface - cap)
	] as const;
}

/** Additional settling time for visible scroll relief, in years. */
export const { scrollIntervalYears } = defaults;
