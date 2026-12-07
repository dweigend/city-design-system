import { encodeKey } from '../../core/ref';
import type { ColonizationFace, VegetationSpec } from '../organic-growth';
import type { SubsurfaceSiteSpec } from '../subsurface-site';

export const siteAddress = 'organic-court';
const culturalSite = 'east-yard';
export const cultural = encodeKey([culturalSite, 'cultural', 'foundation']);
export const owner = { ownerId: 'court-cooperative', ensembleId: 'organic-court' };
export const vacancy = { vacant: true, ticks: 8 };

export const plants = [
	{ id: 'court-tree', archetype: 'tree', size: 5.2, position: [-3.55, 1.65] },
	{ id: 'court-shrub', archetype: 'shrub', size: 1.65, position: [-0.8, 2.7] },
	{ id: 'court-cover', archetype: 'ground-cover', size: 0.8, position: [1.35, -1.15] },
	{ id: 'court-climber', archetype: 'climber', size: 3.2, position: [3.7, 3.4] }
] as const satisfies readonly VegetationSpec[];

export const faces = [
	{
		id: 'court-roof',
		body: 'court',
		kind: 'roof',
		outer: [
			[1, -3, 5],
			[5, -3, 5],
			[5, 1, 5],
			[1, 1, 5]
		],
		anchorSeeds: [
			[1.8, -2.4, 5],
			[4, 0.4, 5]
		],
		light: 0.96,
		moisture: 0.8,
		exposure: 0.22
	},
	{
		id: 'court-facade',
		body: 'court',
		kind: 'facade',
		outer: [
			[1, -3, 0],
			[5, -3, 0],
			[5, -3, 5],
			[1, -3, 5]
		],
		holes: [
			[
				[2, -3, 1],
				[4, -3, 1],
				[4, -3, 2],
				[2, -3, 2]
			]
		],
		anchorSeeds: [[1.5, -3, 0.65]],
		light: 0.6,
		moisture: 0.85,
		exposure: 0.28
	}
] as const satisfies readonly ColonizationFace[];

export const works = {
	address: siteAddress,
	groundwaterZ: -1.8,
	section: { min: [-8, -1.3], max: [8, 3], floorZ: -14 },
	basements: [{ address: 'court-basement', bounds: { min: [-3, -2, -3.4], max: [0, 2, -1.25] } }],
	footings: [
		{
			address: 'court-pad',
			loadKn: 920,
			contact: { min: [1.65, -0.85, -0.8], max: [3.25, 0.85, -0.5] }
		}
	],
	utilities: [
		{
			address: 'supply-main',
			kind: 'tunnel',
			service: 'water',
			start: [-6, 0, -2.45],
			end: [7, 0, -2.45],
			radiusM: 0.3
		},
		{
			address: 'rain-cistern',
			kind: 'cistern',
			service: 'drainage',
			bounds: { min: [-4.7, -5, -3.7], max: [-3.4, -3.65, -2.2] }
		}
	],
	culturalPlots: [{ address: culturalSite, min: [5, 2], max: [7, 3.7] }]
} as const satisfies Omit<SubsurfaceSiteSpec, 'terrain'>;

export const renewal = {
	address: 'rebuilt-workshop',
	siteAddress: culturalSite,
	cells: ['east-datum'],
	datum: 'above',
	owner,
	use: 'workshop',
	volumeM3: 12
} as const;
