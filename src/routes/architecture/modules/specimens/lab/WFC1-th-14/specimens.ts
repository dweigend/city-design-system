import type { SpecimenBody, StudySpecimen } from '../../specimen';
import { th14 } from '../../th-14';
import { cells, fullZone, isSolid, target, type Grid, type ZoneZ } from './extract';
import { occupancyIou } from './metrics';
import { solveOverlapWfc } from './overlap-wfc';
import { sampleControl, seeds, solvePairWfc, type FixedCells, type SeedRun } from './pair-wfc';

export function gridToSpecimen(id: string, title: string, grid: Grid, seed: number): StudySpecimen {
	const bodies: SpecimenBody[] = [];
	for (const [index, [x, y, z]] of cells.entries()) {
		const module = grid[index];
		if (isSolid(module)) bodies.push({ module, x: [x, x], y: [y, y], levels: [z, z] });
	}
	return {
		id,
		title,
		seed,
		bodies,
		site: th14.site,
		lattice: 'box',
		levelHeightM: 3,
		storeys: 10,
		system: 'stack',
		massSlots: { plinth: 'stone', band: 'rose', upper: 'glazed-crown' },
		camera: th14.camera
	};
}

export const controlRuns = seeds.map((seed): SeedRun => ({ seed, ...sampleControl(seed) }));
export const pairRuns = seeds.map((seed): SeedRun => ({ seed, ...solvePairWfc(seed) }));
export const overlapRuns = seeds.map((seed): SeedRun => ({ seed, ...solveOverlapWfc(seed) }));
export const openedZone: ZoneZ = [2, 9];
export const fixedPlinthCells: FixedCells = new Map(
	cells.flatMap(([, , z], index) => (z < openedZone[0] ? [[index, target.grid[index]]] : []))
);
export const controlFixedRuns = seeds.map((seed): SeedRun => ({
	seed,
	...sampleControl(seed, fixedPlinthCells)
}));
export const pairFixedRuns = seeds.map((seed): SeedRun => ({
	seed,
	...solvePairWfc(seed, { fixedCells: fixedPlinthCells })
}));
export const overlapFixedRuns = seeds.map((seed): SeedRun => ({
	seed,
	...solveOverlapWfc(seed, { fixedCells: fixedPlinthCells })
}));

function rankRepresentatives(runs: readonly SeedRun[], zone = fullZone) {
	const ranked = runs
		.flatMap(({ seed, ok, grid }) =>
			ok && grid
				? [{ seed, grid, iou: occupancyIou(grid, target.grid, false, zone), key: grid.join(',') }]
				: []
		)
		.sort((a, b) => b.iou - a.iou || a.seed - b.seed);
	const best = ranked[0];
	if (!best) return undefined;
	const middle = Math.floor(ranked.length / 2);
	const medianIou =
		ranked.length % 2 ? ranked[middle].iou : (ranked[middle - 1].iou + ranked[middle].iou) / 2;
	const nearestMedian = (a: typeof best, b: typeof best) =>
		Math.abs(a.iou - medianIou) - Math.abs(b.iou - medianIou) || a.seed - b.seed;
	const byMedian = [...ranked].sort(nearestMedian);
	return {
		best,
		median: byMedian[0],
		alternate: byMedian.find(({ key }) => key !== best.key),
		medianIou
	};
}

export function selectRepresentatives(runs: readonly SeedRun[], zone = fullZone) {
	const representatives = rankRepresentatives(runs, zone);
	if (!representatives) throw new RangeError('No valid runs to rank');
	return representatives;
}

export const controlFixedRepresentatives = selectRepresentatives(controlFixedRuns, openedZone);
export const pairFixedRepresentatives = selectRepresentatives(pairFixedRuns, openedZone);
export const overlapFixedRepresentatives = selectRepresentatives(overlapFixedRuns, openedZone);

function fixedSpecimens(
	arm: 'pair' | 'overlap',
	label: string,
	{ best, alternate }: ReturnType<typeof selectRepresentatives>
) {
	return [
		gridToSpecimen(
			`wfc1-th14-${arm}-fixed-best`,
			`${label} fixed plinth, best match`,
			best.grid,
			best.seed
		),
		...(alternate
			? [
					gridToSpecimen(
						`wfc1-th14-${arm}-fixed-alt`,
						`${label} fixed plinth, alternate`,
						alternate.grid,
						alternate.seed
					)
				]
			: [])
	];
}

const control = selectRepresentatives(controlRuns).median;
const controlFixed = controlFixedRepresentatives.median;
const { best, alternate } = selectRepresentatives(pairRuns);
export const overlapRepresentatives = rankRepresentatives(overlapRuns);
const overlapSpecimens: StudySpecimen[] = [];
if (overlapRepresentatives) {
	const { best, alternate } = overlapRepresentatives;
	overlapSpecimens.push(
		gridToSpecimen(
			'wfc1-th14-overlap-free-best',
			'Overlapping WFC best match',
			best.grid,
			best.seed
		)
	);
	if (alternate)
		overlapSpecimens.push(
			gridToSpecimen(
				'wfc1-th14-overlap-free-alt',
				'Overlapping WFC alternate',
				alternate.grid,
				alternate.seed
			)
		);
}

export const wfc1Th14Specimens: readonly StudySpecimen[] = [
	gridToSpecimen('wfc1-th14-target', 'TH-14 target massing', target.grid, th14.seed),
	gridToSpecimen('wfc1-th14-ctrl-free', 'Independent control', control.grid, control.seed),
	gridToSpecimen('wfc1-th14-pair-free-best', 'Pair WFC best match', best.grid, best.seed),
	...(alternate
		? [
				gridToSpecimen(
					'wfc1-th14-pair-free-alt',
					'Pair WFC alternate',
					alternate.grid,
					alternate.seed
				)
			]
		: []),
	...overlapSpecimens,
	gridToSpecimen(
		'wfc1-th14-ctrl-fixed',
		'Independent control, fixed plinth',
		controlFixed.grid,
		controlFixed.seed
	),
	...fixedSpecimens('pair', 'Pair WFC', pairFixedRepresentatives),
	...fixedSpecimens('overlap', 'Overlapping WFC', overlapFixedRepresentatives)
];
