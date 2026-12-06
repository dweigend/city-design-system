import { defaults } from '../../../config/tectonic-studies';
import { required } from '../../core/invariant';
import { readVertexMean } from '../../core/geometry';
import { readBayCells } from '../../domain/address-space';
import { TerrainGrid } from '../../domain/terrain-grid';
import { ground } from './tectonic-parts';
import type { ModulePassportRegister } from '../../domain/module-body';
import { addressSpaceOp } from '../architecture-graph';

export type Bay = readonly [x: number, y: number];

export type TectonicPlan = Readonly<{
	kind: 'carrier';
	grid: TerrainGrid;
	levels: number;
	parcelsByPlanCell?: ReadonlyMap<string, readonly string[]>;
	passport?: ModulePassportRegister;
}>;

function buildPlan(seed: number, levels: number): TectonicPlan {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: defaults.tectonicCellM },
		site: {
			origin: /* Exact arithmetic: origin of the study carrier. */ [0, 0],
			bearing: /* Exact arithmetic: axis-aligned carrier. */ 0,
			length: defaults.siteWidthM,
			width: defaults.siteWidthM
		},
		heightAt: () => ground
	});
	return {
		kind: 'carrier',
		grid,
		levels,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, ['study']]))
	};
}

export function createTectonicSite(
	seed: number,
	levelHeightM: number,
	levels: number,
	plan = buildPlan(seed, levels)
) {
	const addressSpace = {
		lattice: 'box',
		sizing: {
			datumZ: /* Exact arithmetic: carrier datum. */ 0,
			levelHeightM,
			maxLevels: Math.max(levels, plan.levels)
		}
	} as const;
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = addressed.value;
	const columns = new Map(
		site.columns.map(({ planCellId, corners }) => {
			const [x, y] = readVertexMean(corners.map(({ position }) => position));
			return [
				[Math.floor(x / defaults.tectonicCellM), Math.floor(y / defaults.tectonicCellM)].join('/'),
				planCellId
			];
		})
	);
	const column = (bay: Bay) => required(columns.get(bay.join('/')), 'study column');
	const cell = (bay: Bay, level: number) =>
		required(readBayCells(site.space, `${column(bay)}/level/${level}`)[0], 'study bay').id;
	return { plan, addressSpace, site, column, cell };
}

export type TectonicSite = ReturnType<typeof createTectonicSite>;
