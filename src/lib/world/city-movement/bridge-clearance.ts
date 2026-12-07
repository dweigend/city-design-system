import type { Vec3 } from '../../core/geometry';
import { readRibbonRim } from '../../core/mesh';
import { accessDeckThicknessM } from '../../domain/movement-network';
import { defaults } from '../../../config/city-movement';
import type { BridgePatchCheck } from './terrain-bound';

const trianglesPerStrip = /* Exact arithmetic: a quad strip has two underside triangles. */ 2;

type DeckPoint = { point: Vec3; at: number };

function run(a: Vec3, b: Vec3) {
	return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** First unresolved triangle and the split path to its failed leaf. */
export type BridgeClearanceFailure = Readonly<{
	triangle: number;
	splits: readonly boolean[];
}>;

/** Returns the first failed leaf of the swept ribbon, or undefined when it clears.
 * An earlier search of the same XY ribbon at lower elevations certifies every subtree
 * before its failed leaf. The split order, probe bounds, and dry-seat allowances depend
 * only on XY geometry and chainage. Raising Z preserves the preceding partial proof. */
export function readBridgeClearanceFailure(
	profile: readonly DeckPoint[],
	length: number,
	patchFits: BridgePatchCheck,
	certifiedPrefix?: BridgeClearanceFailure
): BridgeClearanceFailure | undefined {
	const { bridgeAbutmentLengthM, bridgeSeatToleranceM, bridgeClearanceResolutionM } = defaults;
	const halfSpanSeat = length / (2 * bridgeAbutmentLengthM);

	// Only the active recursion path needs midpoints. Sibling triangles are certified in order
	// and each deeper split writes a separate slot.
	const midpoints: [number, number, number][] = [];
	const failedSplits: boolean[] = [];
	const half = /* Exact arithmetic: midpoint of the split edge. */ 0.5;

	function split(
		a: Vec3,
		b: Vec3,
		c: Vec3,
		atA: number,
		atB: number,
		atC: number,
		depth: number,
		followsPrefix: boolean
	) {
		const middle = (midpoints[depth] ??=
			/* Exact arithmetic: scratch XYZ storage is overwritten before use. */ [0, 0, 0]);
		middle[0] = a[0] * half + b[0] * half;
		middle[1] = a[1] * half + b[1] * half;
		middle[2] = a[2] * half + b[2] * half;
		const at = (atA + atB) / 2;
		const skipFirst = followsPrefix && certifiedPrefix?.splits[depth] === true;
		if (!skipFirst && !certify(a, middle, c, atA, at, atC, depth + 1, followsPrefix)) {
			failedSplits.push(false);
			return false;
		}
		if (!certify(middle, b, c, at, atB, atC, depth + 1, skipFirst)) {
			failedSplits.push(true);
			return false;
		}
		return true;
	}

	function certify(
		a: Vec3,
		b: Vec3,
		c: Vec3,
		atA: number,
		atB: number,
		atC: number,
		depth: number,
		followsPrefix: boolean
	): boolean {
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
		if (ab >= bc && ab >= ca) return split(a, b, c, atA, atB, atC, depth, followsPrefix);
		return bc >= ca
			? split(b, c, a, atB, atC, atA, depth, followsPrefix)
			: split(c, a, b, atC, atA, atB, depth, followsPrefix);
	}

	const deck = profile.map(({ point }) => point);
	const width = defaults.bridgeWidthM;
	const rims = deck.map((_, i) => readRibbonRim(deck, i, width, accessDeckThicknessM));
	let triangle = 0;
	for (let i = 1; i < rims.length; i++) {
		const [left, right] = rims[i - 1];
		const [nextLeft, nextRight] = rims[i];
		const start = profile[i - 1].at;
		const end = profile[i].at;
		// The underside ribbon face runs right to left around each ring.
		if (!certifyTriangle(right, left, nextLeft, start, start, end)) break;
		if (!certifyTriangle(right, nextLeft, nextRight, start, end, end)) break;
	}
	if (triangle < (rims.length - 1) * trianglesPerStrip)
		return { triangle, splits: failedSplits.reverse() };

	function certifyTriangle(a: Vec3, b: Vec3, c: Vec3, atA: number, atB: number, atC: number) {
		const prefixTriangle = certifiedPrefix?.triangle ?? -1;
		if (
			triangle >= prefixTriangle &&
			!certify(
				a,
				b,
				c,
				atA,
				atB,
				atC,
				/* Exact arithmetic: root recursion depth. */ 0,
				triangle === prefixTriangle
			)
		)
			return false;
		triangle++;
		return true;
	}
}
