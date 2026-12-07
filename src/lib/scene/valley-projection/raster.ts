import { defaults } from '../../../config/valley-projection';
import type { TerrainField } from '../surface';
import type { Valley } from '../../domain/valley';
import type { ReachFrame } from './frame';
import { generalizeRelief } from './relief';

const sampleStep = defaults.valleyRasterStepM;
const channels = /* Exact arithmetic: RGBA channels per texel. */ 4;

export type RasterSamples = {
	heights: Float64Array;
	banks: Float32Array;
	waters: Float64Array;
	influenced: Uint8Array;
	valley: Valley;
};

/** Samples elevations and distance to the bank independently of the visible triangle grid.
 * Gradients stay in true meters. The optional snapshot belongs to the same fixed frame.
 * With `generalize`, dry ground beyond the bank band is smoothed for display (see
 * generalizeRelief); the reported relief range keeps the true heights. */
export function terrainField(
	valley: Valley | undefined,
	frame: Pick<ReachFrame, 'length' | 'toWorld'> & {
		sample: (x: number, y: number) => { height: number; water: number; bank: number };
	},
	width: number,
	cache?: { samples?: RasterSamples },
	generalize = false
) {
	const columns = Math.ceil(frame.length / sampleStep) + 1;
	const rows = Math.ceil(width / sampleStep) + 1;
	const dx = frame.length / (columns - 1);
	const dy = width / (rows - 1);
	const samples = new Float32Array(columns * rows * channels);
	const influence = cache && valley?.hasRunoffInfluence;
	const previous = influence && cache?.samples;
	const heights = influence && new Float64Array(columns * rows);
	const banks = influence && new Float32Array(columns * rows);
	const waters = new Float64Array(columns * rows);
	const influenced = influence && new Uint8Array(columns * rows);
	// Only reuse the full snapshot when projecting the exact same valley instance.
	const sameRunoff = previous !== undefined && previous.valley === valley;
	let low = Infinity;
	let high = -Infinity;
	for (let row = 0; row < rows; row++) {
		const y = row * dy - width / 2;
		for (let column = 0; column < columns; column++) {
			const node = row * columns + column;
			const x = column * dx - frame.length / 2;
			let height: number;
			let bank: number;
			let water: number;
			const hasInfluence = sameRunoff
				? (previous?.influenced[node] ?? 0)
				: Number(influence !== undefined && influence.call(valley, ...frame.toWorld(x, y)));
			if (influenced) influenced[node] = hasInfluence;
			if (previous && (sameRunoff || (!hasInfluence && !previous.influenced[node]))) {
				height = previous.heights[node];
				bank = previous.banks[node];
				water = previous.waters[node];
			} else {
				const ground = frame.sample(x, y);
				height = ground.height;
				water = ground.water;
				bank = Math.max(
					-defaults.valleyRasterBankLimitM,
					Math.min(defaults.valleyRasterBankLimitM, ground.bank)
				);
			}
			if (heights && banks) {
				heights[node] = height;
				banks[node] = bank;
			}
			waters[node] = water;
			const i = channels * node;
			samples[i] = height;
			samples[i + /* Exact arithmetic: bank distance occupies the fourth channel. */ 3] = bank;
			low = Math.min(low, height);
			high = Math.max(high, height);
		}
	}
	if (cache)
		cache.samples =
			valley && influence && heights && banks && influenced
				? { heights, banks, waters, influenced, valley }
				: undefined;
	const offsetAt = generalize
		? generalizeRelief(samples, waters, columns, rows, dx, dy, frame.length, width)
		: undefined;
	writeGradients(samples, columns, rows, dx, dy);
	const field: TerrainField = { columns, rows, width: frame.length, depth: width, samples };
	return {
		field,
		lowestM: low,
		highestM: high,
		offsetAt
	};
}

/** Writes smoothed XY gradients in true meters into the second and third channels. */
function writeGradients(
	samples: Float32Array,
	columns: number,
	rows: number,
	dx: number,
	dy: number
) {
	const stride = channels * columns;
	// Average the cross-axis derivative over an 80 m band so that shadow does not
	// pick out individual solve-grid diagonals. Contours still read the true 20 m heights.
	for (let row = 0; row < rows; row++) {
		const middle = row * stride;
		const back = Math.max(0, row - 1) * stride;
		const front = Math.min(rows - 1, row + 1) * stride;
		const south = Math.max(0, row - defaults.valleyRasterGradientReachSamples) * stride;
		const north = Math.min(rows - 1, row + defaults.valleyRasterGradientReachSamples) * stride;
		const acrossDenominator =
			/* Exact arithmetic: sum of gradient weights. */ 4 *
			(Math.min(rows - 1, row + 1) - Math.max(0, row - 1)) *
			dy;
		for (let column = 0; column < columns; column++) {
			const center = column * channels;
			const left = Math.max(0, column - 1) * channels;
			const right = Math.min(columns - 1, column + 1) * channels;
			const west = Math.max(0, column - defaults.valleyRasterGradientReachSamples) * channels;
			const east =
				Math.min(columns - 1, column + defaults.valleyRasterGradientReachSamples) * channels;
			const alongSouth = samples[south + right] - samples[south + left];
			const alongMiddle = samples[middle + right] - samples[middle + left];
			const alongNorth = samples[north + right] - samples[north + left];
			const acrossWest = samples[front + west] - samples[back + west];
			const acrossCenter = samples[front + center] - samples[back + center];
			const acrossEast = samples[front + east] - samples[back + east];
			samples[middle + center + 1] =
				(alongSouth + 2 * alongMiddle + alongNorth) /
				/* Exact arithmetic: sum of gradient weights. */ (4 * ((right - left) / channels) * dx);
			samples[middle + center + 2] =
				(acrossWest + 2 * acrossCenter + acrossEast) / acrossDenominator;
		}
	}
}
