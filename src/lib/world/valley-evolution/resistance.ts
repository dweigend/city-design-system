import { defaults } from '../../../config/valley-evolution';
import { Random } from '../../core/random';
import type { Valley } from '../../domain/valley';
import { createGrid, type EvolutionGrid, type Frame } from './window';

const lastPatchOffset = /* Exact arithmetic: a patch includes its neighbor toward the edge. */ 2;

function createLattice(layout: EvolutionGrid, read: (x: number, y: number) => number) {
	const { columns, rows } = layout.grid;
	const values = Float64Array.from({ length: columns * rows }, (_, cell) =>
		read(...layout.position(cell % columns, Math.floor(cell / columns)))
	);
	return (x: number, y: number) => {
		const [column, row] = layout.coordinates(x, y);
		const u = Math.min(columns - lastPatchOffset, Math.max(0, Math.floor(column)));
		const v = Math.min(rows - lastPatchOffset, Math.max(0, Math.floor(row)));
		const s = Math.min(1, Math.max(0, column - u));
		const t = Math.min(1, Math.max(0, row - v));
		const i = v * columns + u;
		return (
			(1 - t) * ((1 - s) * values[i] + s * values[i + 1]) +
			t * ((1 - s) * values[i + columns] + s * values[i + columns + 1])
		);
	};
}

export function createResistance(
	valley: Valley,
	frame: Frame,
	sweep: EvolutionGrid,
	hasSwept: (cell: number) => boolean
) {
	const padding = defaults.reachPaddingM + valley.course.bankfullWidth;
	const terrain = createGrid(frame, padding, defaults.resistanceSampleM);
	const bluff = createLattice(terrain, (x, y) => {
		const { height, water } = valley.sampleTerrain(x, y);
		const rise = Math.max(0, height - water) / defaults.terraceResistanceHeightM;
		return 1 / (1 + rise * rise);
	});
	const random = Random.create({ seed: valley.seed }).derive('resistance');
	const erodibility = createLattice(createGrid(frame, padding, defaults.resistanceLatticeM), () =>
		random.number({ min: defaults.erodibilityMin, max: defaults.erodibilityMax })
	);
	return (x: number, y: number) => {
		const baseline = erodibility(x, y);
		return hasSwept(sweep.cellIndex(x, y)) ? baseline : baseline * bluff(x, y);
	};
}
