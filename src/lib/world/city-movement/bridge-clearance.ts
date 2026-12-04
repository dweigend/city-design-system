import { interpolation, type Vec3 } from '../../core/geometry';
import { readRibbonRim } from '../../core/mesh';
import { accessDeckThicknessM } from '../../domain/movement-network';
import { defaults } from '../../../config/city-movement';
import type { BridgePatchCheck } from './terrain-bound';

type DeckPoint = { point: Vec3; at: number };

function run(a: Vec3, b: Vec3) {
	return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Certifies both triangles of every ribbon strip. Refines uncertain patches with a smaller
 * enclosing strip so the terrain bound accounts for mitered edges and sloping approaches.
 * The profile survey separately reserves freeboard over the sampled channel. */
export function bridgeClears(
	profile: readonly DeckPoint[],
	length: number,
	patchFits: BridgePatchCheck
) {
	const { bridgeAbutmentLengthM, bridgeSeatToleranceM, bridgeClearanceResolutionM } = defaults;
	const halfSpanSeat = length / (2 * bridgeAbutmentLengthM);

	function split(a: Vec3, b: Vec3, c: Vec3, atA: number, atB: number, atC: number) {
		const middle = interpolation(a, b, /* Exact arithmetic: midpoint of the split edge. */ 0.5);
		const at = (atA + atB) / 2;
		return certify(a, middle, c, atA, at, atC) && certify(middle, b, c, at, atB, atC);
	}

	function certify(a: Vec3, b: Vec3, c: Vec3, atA: number, atB: number, atC: number): boolean {
		const minX = Math.min(a[0], b[0], c[0]);
		const maxX = Math.max(a[0], b[0], c[0]);
		const minY = Math.min(a[1], b[1], c[1]);
		const maxY = Math.max(a[1], b[1], c[1]);
		const low = Math.min(a[2], b[2], c[2]);
		const seat = Math.min(
			1,
			Math.max(atA, atB, atC) / bridgeAbutmentLengthM,
			(length - Math.min(atA, atB, atC)) / bridgeAbutmentLengthM,
			halfSpanSeat
		);
		const dryM = low - accessDeckThicknessM * seat + bridgeSeatToleranceM * (1 - seat);
		if (patchFits(minX, minY, maxX, maxY, dryM, low - accessDeckThicknessM)) return true;
		if (Math.max(maxX - minX, maxY - minY) <= bridgeClearanceResolutionM) return false;
		const ab = run(a, b);
		const bc = run(b, c);
		const ca = run(c, a);
		if (ab >= bc && ab >= ca) return split(a, b, c, atA, atB, atC);
		return bc >= ca ? split(b, c, a, atB, atC, atA) : split(c, a, b, atC, atA, atB);
	}

	const deck = profile.map(({ point }) => point);
	const width = defaults.bridgeWidthM;
	const rims = deck.map((_, i) => readRibbonRim(deck, i, width, accessDeckThicknessM));
	return rims.slice(1).every(([nextLeft, nextRight], i) => {
		const [left, right] = rims[i];
		const start = profile[i].at;
		const end = profile[i + 1].at;
		// The underside ribbon face runs right to left around each ring.
		return (
			certify(right, left, nextLeft, start, start, end) &&
			certify(right, nextLeft, nextRight, start, end, end)
		);
	});
}
