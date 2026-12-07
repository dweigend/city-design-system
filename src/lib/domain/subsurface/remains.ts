import { defaults } from '../../../config/subsurface';
import type { Bounds3, Vec2 } from '../../core/geometry';
import type { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';
import { validateSubsurfaceBounds } from './clearance';
import type { SoilColumn } from './soil';

export type RemainsSpec = Readonly<{
	address: string;
	min: Vec2;
	max: Vec2;
	kind?: 'foundation' | 'wall';
	ageTicks?: number;
}>;

export function buildCulturalRemains(column: SoilColumn, site: RemainsSpec, random: Random) {
	const cultural = column.strata.find(({ kind }) => kind === 'cultural');
	if (!cultural) throw new RangeError('Expected a cultural stratum');
	if (cultural.topZ - cultural.bottomZ <= Math.sqrt(Number.EPSILON)) return;
	const kind = site.kind ?? 'foundation';
	if (kind !== 'foundation' && kind !== 'wall')
		throw new RangeError('Invalid cultural remains kind');
	const address = encodeKey([site.address, 'cultural', kind]);
	const rng = random.derive(address);
	const [min, max] = defaults.remainsPlanFraction;
	const [width, planDepth] = site.max.map(
		(edge, axis) => (edge - site.min[axis]) * rng.number({ min, max })
	);
	const depth = kind === 'wall' ? planDepth * defaults.remainsWallDepthRatio : planDepth;
	const [minAge, maxAge] = defaults.remainsAgeTicks;
	const ageTicks =
		site.ageTicks ??
		random.derive(encodeKey([address, 'age'])).number({ min: minAge, max: maxAge, integer: true });
	if (!Number.isSafeInteger(ageTicks) || ageTicks < 0)
		throw new RangeError('Invalid cultural stock age');
	const x = (site.min[0] + site.max[0] - width) / 2;
	const y = (site.min[1] + site.max[1] - depth) / 2;
	const margin = (cultural.topZ - cultural.bottomZ) * defaults.remainsLayerMargin;
	const limits: Bounds3 = {
		min: [x, y, cultural.bottomZ + margin],
		max: [x + width, y + depth, cultural.topZ - margin]
	};
	validateSubsurfaceBounds(limits);
	return { address, kind, siteAddress: site.address, bounds: limits, ageTicks };
}
