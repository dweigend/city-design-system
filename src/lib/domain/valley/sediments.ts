import { Random } from '../../core/random';
import { defaults } from './settings';

/** Cut materials in order from the base to the terrain surface. */
export const sedimentSlots = Object.freeze(['earth', 'limestone', 'sandstone', 'humus'] as const);

/** Samples the three ordered contacts above the base in true meters, bottom to top.
 * The cut depth is positive and at least the minimum depth at the valley's lowest point.
 * World XY meters make a contact continuous wherever two edges meet.
 */
export function createSedimentProfile(seed: number) {
	const random = Random.create({ seed }).derive('sediment');
	const turn = /* Exact arithmetic: radians in one revolution. */ 2 * Math.PI;
	const bearing = random.number({ max: turn });
	const broadPhase = random.number({ max: turn });
	const ripplePhase = random.number({ max: turn });
	const cos = Math.cos(bearing);
	const sin = Math.sin(bearing);
	const {
		sedimentFoldReachM,
		sedimentRippleReachM,
		sedimentDipRatio,
		sedimentReliefFollowRatio,
		sedimentBedrockTopRatio,
		sedimentLimestoneTopRatio,
		sedimentHumusDepthRatio
	} = defaults;
	return (x: number, y: number, depthM: number, minimumDepthM: number) => {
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
