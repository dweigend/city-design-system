import { Random } from '../random';
import { createSpectreTiling, createWangTileGrid, drawPowerSamples } from './index';

export function example() {
	const random = Random.create({ seed: /* Exact arithmetic: fixed example seed. */ 51 });
	const samples = drawPowerSamples(
		{
			outline: [
				[0, 0],
				[8, 0],
				[8, 6],
				[0, 6]
			],
			holes: [
				[
					[3, 2],
					[5, 2],
					[5, 4],
					[3, 4]
				]
			]
		},
		[{ radius: 1 }, { radius: 0.75 }, { radius: 0.5 }],
		random.derive('grove'),
		{ includeCells: true }
	);
	const grid = createWangTileGrid(
		3,
		2,
		[
			{ north: 'grass', east: 'grass', south: 'grass', west: 'grass' },
			{ north: 'grass', east: 'water', south: 'grass', west: 'water' }
		],
		random.derive('wang')
	);
	const spectres = createSpectreTiling({ min: [0, 0], max: [8, 6] }, 1);

	return {
		points: samples.points,
		report: samples.report,
		rows: grid,
		spectreCount: spectres.length
	};
}

if (import.meta.main) console.log(example());
