import { Random } from '../../core/random';
import { buildWorldVegetation } from './index';

export function buildOrganicGrowthExample() {
	return buildWorldVegetation(
		{ id: 'hedge', archetype: 'shrub', size: 2, position: [1, 2] },
		{ mode: 'slope', origin: [0, 0], datumZ: 0, grade: [0.015, 0] },
		[{ id: 'water-main', bounds: { min: [0.5, 2.4, -1.3], max: [1.8, 2.6, -0.1] } }],
		Random.create({ seed: 9 })
	);
}
