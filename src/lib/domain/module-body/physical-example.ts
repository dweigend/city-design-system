import { buildFreeBody, buildRibbonBody, buildPrismCut } from './index';

export function physicalBodyExample() {
	const host = buildFreeBody({
		body: 'gallery',
		frame: 'world',
		originM: [0, 0, 0],
		sizeM: [8, 8, 4],
		bearing: 'ground',
		profile: [
			[0, 0],
			[1, 0],
			[1, 0.6],
			[0.6, 1],
			[0, 1]
		]
	});
	const shaft = buildPrismCut(
		host,
		{
			face: 'top',
			exit: 'base',
			mode: 'pierce',
			rimM: [
				[2, 2, 4],
				[4, 2, 4],
				[3, 4, 4]
			],
			direction: [0.1, 0, -1]
		},
		'shaft'
	);
	const ribbon = buildRibbonBody({
		body: 'fold',
		frame: 'world',
		pathM: [
			[0, 0.25],
			[2, 0.25],
			[4, 1.25],
			[4, 4],
			[7, 5]
		],
		uses: ['floor', 'ramp', 'wall', 'roof'],
		widthM: 2,
		thicknessM: 0.5,
		bearing: 'ground'
	});
	return { host, shaft, ribbon };
}
