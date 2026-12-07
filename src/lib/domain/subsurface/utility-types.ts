import { defaults } from '../../../config/subsurface';
import type { Bounds3, Vec3 } from '../../core/geometry';
import type { SoilColumn } from './soil';
import type { TerrainSampler } from './terrain';

export const serviceDepthBandsM = {
	energy: defaults.energyDepthBandM,
	water: defaults.waterDepthBandM,
	drainage: defaults.drainageDepthBandM
};
export type Service = keyof typeof serviceDepthBandsM;
type Linear = Readonly<{ start: Vec3; end: Vec3; radiusM: number }>;
export type Riser = Linear & Readonly<{ kind: 'riser'; mainEnd: Vec3 }>;
export type Borehole = Linear & Readonly<{ kind: 'probe'; service: 'energy' }>;
export type UtilitySpec = Readonly<{ address: string; service: Service; clearanceM?: number }> &
	(
		| (Linear & Readonly<{ kind: 'pipe' | 'tunnel' }>)
		| Riser
		| Borehole
		| Readonly<{ kind: 'cistern'; bounds: Bounds3 }>
	);
export type Survey = Readonly<{ terrain: TerrainSampler; columnAt?: (point: Vec3) => SoilColumn }>;
export type GroundFit = (a: Vec3, b: Vec3, minDepthM: number, maxDepthM: number) => boolean;
