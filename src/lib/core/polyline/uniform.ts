function length(x: number, y: number) {
	return Math.sqrt(x * x + y * y);
}

export function createUniformPolyline(xy: ArrayLike<number>, spacing: number): Float64Array {
	if (
		xy.length < /* Exact arithmetic: two packed endpoints. */ 4 ||
		xy.length % 2 !== 0 ||
		!Number.isFinite(spacing) ||
		spacing <= 0
	)
		throw new RangeError('invalid-polyline-spacing');
	const last = xy.length / 2 - 1;
	const stations = new Float64Array(last + 1);
	for (let i = 1; i <= last; i++) {
		const segment = length(xy[2 * i] - xy[2 * i - 2], xy[2 * i + 1] - xy[2 * i - 1]);
		if (!(segment > 0) || !Number.isFinite(segment)) throw new RangeError('invalid-polyline');
		stations[i] = stations[i - 1] + segment;
	}
	const count = Math.max(1, Math.round(stations[last] / spacing));
	const samples = new Float64Array(2 * (count + 1));
	samples.set([xy[0], xy[1]]);
	samples.set([xy[2 * last], xy[2 * last + 1]], 2 * count);
	let edge = 1;
	for (let i = 1; i < count; i++) {
		const station = (stations[last] * i) / count;
		while (stations[edge] < station) edge++;
		const share = (station - stations[edge - 1]) / (stations[edge] - stations[edge - 1]);
		const start = 2 * (edge - 1);
		samples[2 * i] = xy[start] + share * (xy[start + 2] - xy[start]);
		samples[2 * i + 1] = xy[start + 1] + share * (xy[start + 3] - xy[start + 1]);
	}
	return samples;
}

export function readPolylineBend(xy: ArrayLike<number>, index: number) {
	const ax = xy[index] - xy[index - 2];
	const ay = xy[index + 1] - xy[index - 1];
	const bx = xy[index + 2] - xy[index];
	const by = xy[index + 3] - xy[index + 1];
	const x = ax + bx;
	const y = ay + by;
	const chord = length(x, y);
	const denominator = length(ax, ay) * length(bx, by) * chord;
	if (!(denominator > 0) || !Number.isFinite(denominator)) throw new RangeError('degenerate-bend');
	return { nx: -y / chord, ny: x / chord, curvature: (2 * (ax * by - ay * bx)) / denominator };
}
