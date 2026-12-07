import { defaults } from '../../../config/valley-projection';

const channels = /* Exact arithmetic: RGBA channels per texel. */ 4;

/** One-dimensional normalized Gaussian weights for a standard deviation in samples. */
function gaussian(sigma: number) {
	const reach = Math.ceil(defaults.valleyReliefSmoothingReachSigmas * sigma);
	const weights = Array.from({ length: 2 * reach + 1 }, (_, i) =>
		Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma))
	);
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	return { reach, weights: weights.map((weight) => weight / total) };
}

/** Blurs packed heights along one axis with edge clamping. */
function blurAxis(
	source: Float64Array,
	columns: number,
	rows: number,
	sigma: number,
	alongColumns: boolean
) {
	const { reach, weights } = gaussian(sigma);
	const target = new Float64Array(source.length);
	const count = alongColumns ? columns : rows;
	for (let row = 0; row < rows; row++)
		for (let column = 0; column < columns; column++) {
			const at = alongColumns ? column : row;
			let sum = 0;
			for (let k = -reach; k <= reach; k++) {
				const i = Math.max(0, Math.min(count - 1, at + k));
				sum += weights[k + reach] * source[alongColumns ? row * columns + i : i * columns + column];
			}
			target[row * columns + column] = sum;
		}
	return target;
}

/** Cartographic generalization of the displayed relief: dry ground takes a Gaussian-smoothed
 * height averaged over dry samples only, so narrow terrace risers read as soft slopes under
 * vertical exaggeration while the incised bed never drags the banks down. Water, beds and the
 * waterline keep their exact heights: lifts fade in across the bank band, and no dry sample sinks
 * below its solved water level.
 * Rewrites the height channel in place and returns the
 * bilinear height offset in meters for mesh samples in the same frame. */
export function generalizeRelief(
	samples: Float32Array,
	waters: Float64Array,
	columns: number,
	rows: number,
	dx: number,
	dy: number,
	length: number,
	width: number
) {
	const nodes = columns * rows;
	const raw = new Float64Array(nodes);
	const dry = new Float64Array(nodes);
	const weightedDry = new Float64Array(nodes);
	for (let node = 0; node < nodes; node++) {
		raw[node] = samples[channels * node];
		dry[node] = Number(samples[channels * node + 3] > 0);
		weightedDry[node] = raw[node] * dry[node];
	}
	const sigmaM = defaults.valleyReliefSmoothingM;
	const blur = (source: Float64Array) =>
		blurAxis(blurAxis(source, columns, rows, sigmaM / dx, true), columns, rows, sigmaM / dy, false);
	const heights = blur(weightedDry);
	const coverage = blur(dry);
	const [near, far] = defaults.valleyReliefSmoothingBankM;
	const offsets = new Float64Array(nodes);
	for (let node = 0; node < nodes; node++) {
		const t = Math.min(1, Math.max(0, (samples[channels * node + 3] - near) / (far - near)));
		const smooth = coverage[node] > 0 ? heights[node] / coverage[node] : raw[node];
		// Lowering reaches the bank so cut banks soften instead of leaving a crest; raising fades
		// in across the band so the bank never lifts above the waterline.
		const lift =
			Math.max(0, smooth - raw[node]) *
			t *
			t *
			/* Exact arithmetic: cubic smoothstep coefficients. */ (3 - 2 * t);
		const blended = raw[node] + Math.min(0, smooth - raw[node]) + lift;
		offsets[node] = Math.max(blended, Math.min(raw[node], waters[node])) - raw[node];
		samples[channels * node] = raw[node] + offsets[node];
	}
	return (x: number, y: number) => {
		const u = Math.max(0, Math.min(columns - 1, (x + length / 2) / dx));
		const v = Math.max(0, Math.min(rows - 1, (y + width / 2) / dy));
		const left = Math.min(
			columns - /* Exact arithmetic: interpolation cell needs a second column. */ 2,
			Math.floor(u)
		);
		const bottom = Math.min(
			rows - /* Exact arithmetic: interpolation cell needs a second row. */ 2,
			Math.floor(v)
		);
		const fu = u - left;
		const fv = v - bottom;
		const at = (column: number, row: number) => offsets[row * columns + column];
		const south = at(left, bottom) * (1 - fu) + at(left + 1, bottom) * fu;
		const north = at(left, bottom + 1) * (1 - fu) + at(left + 1, bottom + 1) * fu;
		return south * (1 - fv) + north * fv;
	};
}
