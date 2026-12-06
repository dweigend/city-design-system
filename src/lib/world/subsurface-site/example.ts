import { Random } from '../../core/random';
import { buildSubsurfaceSite } from './index';

export function buildSubsurfaceSiteExample() {
	return buildSubsurfaceSite(
		{
			address: 'spring-house',
			terrain: { mode: 'slope', origin: [0, 0], datumZ: 0, grade: [0.08, 0] },
			section: { min: [-5, -2], max: [5, 2] },
			groundwaterZ: -1.2,
			culturalPlots: [{ address: 'east-yard', min: [1, -1], max: [3, 1] }],
			basements: [{ address: 'store', bounds: { min: [-3, -1, -2.6], max: [-1, 1, -0.6] } }]
		},
		Random.create({ seed: 35 })
	);
}
