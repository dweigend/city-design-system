import { required } from '../../core/invariant';
import { Random } from '../../core/random';
import { defaults } from './settings';

/** Cut materials in order from the base to the terrain surface. */
export const sedimentSlots = Object.freeze(['earth', 'limestone', 'sandstone', 'humus'] as const);

const {
	sedimentFoldReachM,
	sedimentRippleReachM,
	sedimentDipRatio,
	sedimentReliefFollowRatio,
	sedimentBedrockTopRatio,
	sedimentLimestoneTopRatio,
	sedimentHumusDepthRatio
} = defaults;

required(
	(sedimentBedrockTopRatio > sedimentDipRatio &&
		sedimentBedrockTopRatio < sedimentLimestoneTopRatio &&
		sedimentLimestoneTopRatio < 1 - sedimentHumusDepthRatio &&
		sedimentHumusDepthRatio > sedimentDipRatio &&
		sedimentReliefFollowRatio >= 0 &&
		sedimentReliefFollowRatio <= 1) ||
		undefined,
	'sediment contacts stay ordered within the cut at every dip'
);

/** Samples the three ordered contacts above the base in true meters, bottom to top.
 * The cut depth is positive and at least the minimum depth at the valley's lowest point.
 * World XY meters make a contact continuous wherever two edges meet.
 * Throws RangeError for non-finite coordinates or invalid depths.
 */
export function createSedimentProfile(seed: number) {
	const random = Random.create({ seed }).derive('sediment');
	const turn = /* Exact arithmetic: radians in one revolution. */ 2 * Math.PI;
	const bearing = random.number({ max: turn });
	const broadPhase = random.number({ max: turn });
	const ripplePhase = random.number({ max: turn });
	const cos = Math.cos(bearing);
	const sin = Math.sin(bearing);
	return (x: number, y: number, depthM: number, minimumDepthM: number) => {
		if (
			!Number.isFinite(x) ||
			!Number.isFinite(y) ||
			!Number.isFinite(depthM) ||
			!Number.isFinite(minimumDepthM) ||
			minimumDepthM <= 0 ||
			depthM < minimumDepthM
		)
			throw new RangeError('Expected finite sediment coordinates and a positive cut depth');
		const along = x * cos + y * sin;
		const across = y * cos - x * sin;
		const broadFold = Math.sin(along / sedimentFoldReachM + broadPhase);
		const ripple = Math.sin(across / sedimentRippleReachM + ripplePhase);
		const dip = ((broadFold + ripple) / 2) * sedimentDipRatio;
		const buriedDepthM = minimumDepthM + sedimentReliefFollowRatio * (depthM - minimumDepthM);
		return [
			buriedDepthM * (sedimentBedrockTopRatio + dip),
			buriedDepthM * (sedimentLimestoneTopRatio + dip),
			depthM * (1 - sedimentHumusDepthRatio + dip)
		] as const;
	};
}
