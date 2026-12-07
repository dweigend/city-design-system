import { groundStoreyRuns, lazyFaceParts, type HousePart, type StoreyRun } from './part-refs';
import { defaults } from '../../../config/house-court';
import { readStoreyElevation, readStoreyHeight, cellCenter } from '../cell-space';
import { side } from './boxes';
import { pick, type CellSolid } from './fills';
import { builtAt, type Context } from './context';
import {
	buildCourtTree,
	buildFigureOpenings,
	buildRoofCap,
	type DressFaces as Faces
} from '../house-dress';
import { exposedWall } from './wall-contact';

const { faceToleranceM } = defaults;

function openingKey(ctx: Context, solid: CellSolid, side: number, storey: number) {
	if (ctx.space.datumAnchored)
		return `${solid.cell.id}/opening/${side}/${ctx.space.datumIndex + storey}`;
	return `${solid.key}/opening/${side}/${storey}`;
}

function figuresOn(ctx: Context, s: CellSolid, i: number, storey: number) {
	const { opening } = ctx.style;
	const wall = side(s.cell.quad, i);
	// Keep the uniform and mixed schedules' distinct coordinate arithmetic.
	const heightM = readStoreyHeight(ctx.space, storey);
	const centerElevationM =
		ctx.space.storeyHeightM === undefined
			? readStoreyElevation(ctx.space, storey) + heightM / 2
			: ctx.space.baseZ + (storey + 1 / 2) * heightM;
	const visible = ctx.adjoiningWalls.length
		? {
				rectangles: exposedWall(
					ctx.adjoiningWalls,
					wall,
					centerElevationM - heightM / 2,
					centerElevationM + heightM / 2
				),
				toleranceM: faceToleranceM
			}
		: undefined;
	return buildFigureOpenings(wall, {
		...opening,
		heightM,
		centerElevationM,
		gapM: s.gapM,
		flat: s.flat,
		visible,
		readKind: () => pick(ctx.random, openingKey(ctx, s, i, storey), opening.kinds)
	});
}

/** Figure openings (and collars) on every exposed side of every storey of each solid. */
export function figureOpenings(ctx: Context, solids: readonly CellSolid[]): HousePart[] {
	return solids.flatMap((s) => {
		if (s.key.endsWith('/roof')) return [];
		const panes: (() => Faces)[] = [];
		const collars: (() => Faces)[] = [];
		const paneRuns: StoreyRun[] = [];
		const collarRuns: StoreyRun[] = [];
		for (let storey = s.fromStorey; storey < s.toStorey; storey += 1)
			s.cell.sides.forEach(({ neighbour }, i) => {
				if (builtAt(ctx, neighbour, storey)) return;
				if (
					ctx.random.derive(`${openingKey(ctx, s, i, storey)}/share`).number() >=
					ctx.style.opening.shareRatio
				)
					return;
				const result = figuresOn(ctx, s, i, storey);
				panes.push(...result.panes);
				collars.push(...result.collars);
				if (result.panes.length) paneRuns.push([s.cell.id, storey, storey + 1]);
				if (result.collars.length) collarRuns.push([s.cell.id, storey, storey + 1]);
			});
		return [
			...lazyFaceParts(`${s.key}/collars`, 'collar', collarRuns, () =>
				collars.flatMap((make) => make())
			),
			...lazyFaceParts(`${s.key}/openings`, 'opening', paneRuns, () =>
				panes.flatMap((make) => make())
			)
		];
	});
}

/** A planted cap on each generated roof when the style enables planters. */
export function caps(ctx: Context, solids: readonly CellSolid[]): HousePart[] {
	if (!ctx.style.parts.planters) return [];
	return solids.flatMap((s) => {
		if (!s.key.endsWith('/roof')) return [];
		const rise = ctx.style.roof.riseRatio * readStoreyHeight(ctx.space, s.fromStorey);
		const elevation = readStoreyElevation(ctx.space, s.fromStorey);
		return lazyFaceParts(`${s.key}/cap`, 'planter', [[s.cell.id, s.fromStorey, s.toStorey]], () =>
			buildRoofCap(s.outline, elevation, rise)
		);
	});
}

/** Trees in a share of the court cells, rising with complexity, each inside its cell. */
export function trees(ctx: Context): HousePart[] {
	const share = ctx.style.parts.treeShareRatio * ctx.complexity;
	return ctx.space.cells.flatMap((cell) => {
		if (
			ctx.occupancy.get(cell.id)?.role !== 'court' ||
			ctx.random.derive(`${cell.id}/tree`).number() >= share
		)
			return [];
		const { trunk, crown } = buildCourtTree(cell.quad, cellCenter(cell), ctx.space.baseZ);
		return [
			...lazyFaceParts(`${cell.id}/trunk`, 'trunk', groundStoreyRuns(cell.id), trunk),
			...lazyFaceParts(`${cell.id}/crown`, 'foliage', groundStoreyRuns(cell.id), crown)
		];
	});
}
