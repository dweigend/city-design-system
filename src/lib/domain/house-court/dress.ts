import { groundStoreyRuns, lazyFaceParts, type HousePart, type StoreyRun } from './part-refs';
import { defaults } from '../../../config/house-court';
import { readStoreyElevation, readStoreyHeight } from '../cell-space';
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

function figuresOn(ctx: Context, solid: CellSolid, sideIndex: number, storey: number) {
	const { opening } = ctx.style;
	const wall = side(solid.cell.quad, sideIndex);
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
		gapM: solid.gapM,
		flat: solid.flat,
		visible,
		readShape: () => pick(ctx.random, openingKey(ctx, solid, sideIndex, storey), opening.shapes)
	});
}

/** Figure openings (and collars) on every exposed side of every storey of each solid. */
export function figureOpenings(ctx: Context, solids: readonly CellSolid[]): HousePart[] {
	return solids.flatMap((solid) => {
		if (solid.key.endsWith('/roof')) return [];
		const panes: (() => Faces)[] = [];
		const collars: (() => Faces)[] = [];
		const paneRuns: StoreyRun[] = [];
		const collarRuns: StoreyRun[] = [];
		for (let storey = solid.fromStorey; storey < solid.toStorey; storey += 1)
			solid.cell.sides.forEach(({ neighbour: neighboringCell }, sideIndex) => {
				if (builtAt(ctx, neighboringCell, storey)) return;
				if (
					ctx.random.derive(`${openingKey(ctx, solid, sideIndex, storey)}/share`).number() >=
					ctx.style.opening.shareRatio
				)
					return;
				const result = figuresOn(ctx, solid, sideIndex, storey);
				panes.push(...result.panes);
				collars.push(...result.collars);
				if (result.panes.length) paneRuns.push([solid.cell.id, storey, storey + 1]);
				if (result.collars.length) collarRuns.push([solid.cell.id, storey, storey + 1]);
			});
		return [
			...lazyFaceParts(`${solid.key}/collars`, 'collar', collarRuns, () =>
				collars.flatMap((make) => make())
			),
			...lazyFaceParts(`${solid.key}/openings`, 'opening', paneRuns, () =>
				panes.flatMap((make) => make())
			)
		];
	});
}

/** A planted cap on each generated roof when the style enables planters. */
export function caps(ctx: Context, solids: readonly CellSolid[]): HousePart[] {
	if (!ctx.style.parts.planters) return [];
	return solids.flatMap((solid) => {
		if (!solid.key.endsWith('/roof')) return [];
		const rise = ctx.style.roof.riseRatio * readStoreyHeight(ctx.space, solid.fromStorey);
		const elevation = readStoreyElevation(ctx.space, solid.fromStorey);
		return lazyFaceParts(
			`${solid.key}/cap`,
			'planter',
			[[solid.cell.id, solid.fromStorey, solid.toStorey]],
			() => buildRoofCap(solid.outline, elevation, rise)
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
		const { trunk, crown } = buildCourtTree(cell.quad, ctx.space.baseZ);
		return [
			...lazyFaceParts(`${cell.id}/trunk`, 'trunk', groundStoreyRuns(cell.id), trunk),
			...lazyFaceParts(`${cell.id}/crown`, 'foliage', groundStoreyRuns(cell.id), crown)
		];
	});
}
