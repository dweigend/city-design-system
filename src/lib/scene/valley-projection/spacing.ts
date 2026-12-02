import { defaults } from '../../../config/valley-projection';
import type { TerrainField } from '../surface';

function slopeAlongSection(field: TerrainField, x: number) {
	const { columns, rows, width, depth, samples } = field;
	const u = (x / width + 0.5) * (columns - 1);
	const col = Math.max(
		0,
		Math.min(
			columns - /* Exact arithmetic: interpolation cell needs a second column. */ 2,
			Math.floor(u)
		)
	);
	const along = u - col;
	const channels = /* Exact arithmetic: RGBA channels per texel. */ 4;
	return (y: number) => {
		const v = (y / depth + 0.5) * (rows - 1);
		const row = Math.max(
			0,
			Math.min(
				rows - /* Exact arithmetic: interpolation cell needs a second row. */ 2,
				Math.floor(v)
			)
		);
		const a = (row * columns + col) * channels;
		const b = a + columns * channels;
		return Math.hypot(
			gradient(samples, a + 1, b + 1, channels, along, v - row),
			gradient(
				samples,
				a + /* Exact arithmetic: Y gradient channel. */ 2,
				b + /* Exact arithmetic: Y gradient channel. */ 2,
				channels,
				along,
				v - row
			)
		);
	};
}

function gradient(
	samples: TerrainField['samples'],
	a: number,
	b: number,
	channels: number,
	along: number,
	across: number
) {
	const low = samples[a] + (samples[a + channels] - samples[a]) * along;
	const high = samples[b] + (samples[b + channels] - samples[b]) * along;
	return low + (high - low) * across;
}

/** Redistributes a fixed number of cross-section vertices towards the terrace risers. */
export function slopeSpacing(
	field: TerrainField,
	x: number,
	from: number,
	to: number,
	count: number
) {
	const steps = Math.max(1, Math.ceil((to - from) / defaults.valleySlopeSampleStepM));
	const width = (to - from) / steps;
	const slopeAt = slopeAlongSection(field, x);
	const mass = /* Exact arithmetic: the cumulative integral begins at zero. */ [0];
	for (let i = 0; i < steps; i++) {
		const slope = slopeAt(from + (i + 0.5) * width);
		const density =
			1 +
			defaults.valleySlopeDensityGain *
				Math.max(
					0,
					Math.min(1, (slope - defaults.valleySlopeDensityStart) / defaults.valleySlopeDensityRange)
				);
		mass.push(mass[i] + density);
	}
	const positions = [];
	let cell = 0;
	for (let i = 1; i < count; i++) {
		const target = (mass[steps] * i) / count;
		while (mass[cell + 1] < target) cell++;
		const fraction = (target - mass[cell]) / (mass[cell + 1] - mass[cell]);
		positions.push(from + (cell + fraction) * width);
	}
	return [...positions, to];
}
