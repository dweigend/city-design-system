import type { Vec2 } from '../../core/geometry';
import type { ValleyEvolutionYear } from './columns';
import type { EvolutionGrid } from './window';

const firstEdge = /* Exact arithmetic: grid row or column at its origin. */ 0;
const penultimate = /* Exact arithmetic: skip the corner on the preceding edge. */ 2;
const sectionBounds = /* Exact arithmetic: base and surface bracket the sediment contacts. */ 2;
const fieldChannels = /* Exact arithmetic: height, X and Y gradient, and signed bank distance. */ 4;

function edge(layout: EvolutionGrid) {
	const { columns, rows } = layout.grid;
	const points: Vec2[] = [];
	for (let i = 0; i < columns; i++) points.push(layout.position(i, firstEdge));
	for (let i = 1; i < rows; i++) points.push(layout.position(columns - 1, i));
	for (let i = columns - penultimate; i >= 0; i--) points.push(layout.position(i, rows - 1));
	for (let i = rows - penultimate; i > 0; i--) points.push(layout.position(firstEdge, i));
	return points;
}

export function createFieldReaders(
	layout: EvolutionGrid,
	readYear: (year: number) => ValleyEvolutionYear
) {
	const { rows, columns, cell } = layout.grid;
	const perimeter = edge(layout);
	const fieldLength = rows * columns * fieldChannels;
	const sectionLength = perimeter.length * (fieldChannels + sectionBounds);
	return {
		fieldLength,
		sectionLength,
		readField(year: number, out: Float32Array) {
			if (out.length !== fieldLength) throw new RangeError('invalid-evolution-field');
			const { sampleTerrain } = readYear(year);
			let minimum = Infinity;
			for (let row = 0; row < rows; row++) {
				for (let column = 0; column < columns; column++) {
					const { height, bank } = sampleTerrain(...layout.position(column, row));
					const index = (row * columns + column) * fieldChannels;
					out[index] = height;
					out[index + 3] = bank;
					minimum = Math.min(minimum, height);
				}
			}
			for (let row = 0; row < rows; row++) {
				const south = Math.max(0, row - 1);
				const north = Math.min(rows - 1, row + 1);
				for (let column = 0; column < columns; column++) {
					const west = Math.max(0, column - 1);
					const east = Math.min(columns - 1, column + 1);
					const index = (row * columns + column) * fieldChannels;
					out[index + 1] =
						(out[(row * columns + east) * fieldChannels] -
							out[(row * columns + west) * fieldChannels]) /
						((east - west) * cell);
					out[index + 2] =
						(out[(north * columns + column) * fieldChannels] -
							out[(south * columns + column) * fieldChannels]) /
						((north - south) * cell);
				}
			}
			return minimum;
		},
		readSection(year: number, out: Float32Array, bottom: number, minimumDepth: number) {
			if (out.length !== sectionLength) throw new RangeError('invalid-evolution-section');
			const valley = readYear(year);
			let i = 0;
			for (const [x, y] of perimeter) {
				out[i++] = bottom;
				for (const z of valley.readColumn(x, y, bottom, minimumDepth)) out[i++] = z;
				out[i++] = valley.sampleTerrain(x, y).height;
			}
		}
	};
}
