import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { target, tiles } from './extract';
import { evaluateBatch, mean } from './metrics';
import { overlapBudget } from './overlap-wfc';
import { seeds } from './pair-wfc';
import {
	controlRuns,
	overlapRepresentatives,
	overlapRuns,
	pairRuns,
	selectRepresentatives
} from './specimens';

type Representatives = ReturnType<typeof selectRepresentatives>;

function experiment(
	runs: typeof controlRuns,
	representatives: Representatives | undefined,
	pick: 'median' | 'best'
) {
	const metrics = evaluateBatch(runs);
	const summary = (sample: Representatives['alternate']) =>
		sample ? { seed: sample.seed, iou: sample.iou } : null;
	return {
		representative: summary(representatives?.[pick]),
		best: summary(representatives?.best),
		median: summary(representatives?.median),
		alternate: summary(representatives?.alternate),
		medianIou: representatives?.medianIou ?? null,
		meanStoreyTV: mean(metrics.storeys.flatMap(({ meanTV }) => (meanTV === null ? [] : [meanTV]))),
		...metrics
	};
}

const batches = {
	'ctrl-free': experiment(controlRuns, selectRepresentatives(controlRuns), 'median'),
	'pair-free': experiment(pairRuns, selectRepresentatives(pairRuns), 'best'),
	'overlap-free': experiment(overlapRuns, overlapRepresentatives, 'best')
};
const report = {
	round: 2,
	rules: {
		seeds,
		tileOrder: tiles,
		tileCounts: target.tileCounts,
		playableGrid: [5, 5, 10],
		paddedGrid: [7, 7, 12],
		windowLattice: [6, 6, 11],
		windowSize: [2, 2, 2],
		windowCounts: Object.fromEntries(target.windowCounts),
		periodic: false,
		rotationAugmentation: false,
		prng: 'mulberry32',
		...overlapBudget
	},
	...batches
};
const out =
	process.argv[2] ??
	'/home/david/.t3/userdata/attachments/architektur-186/shots/rapid-prototype/WFC1-th-14/r2-metrics.json';
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(report, null, 2) + '\n');

const number = (value: number | null) => (value === null ? '—' : value.toFixed(3));
const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);
const shares = (values: (number | null)[]) => values.map(percent).join(' / ');
const measured = ({ median, best }: { median: number | null; best: number | null }) =>
	`${number(median)} / ${number(best)}`;

console.log(`Storey role shares in order ${tiles.join(' / ')}`);
console.table(
	batches['overlap-free'].storeys.map(({ z, target }) => ({
		z,
		'th-14': shares(target),
		...Object.fromEntries(
			Object.entries(batches).map(([name, batch]) => [name, shares(batch.storeys[z].meanShares)])
		)
	}))
);

const table = Object.fromEntries(
	Object.entries(batches).map(([name, batch]) => [
		name,
		{
			Valid: `${batch.valid}/${batch.runCount}`,
			Contradictions: batch.contradictions.total,
			'Budget aborts': batch.budgetAborts.total,
			Empty: batch.emptyCount,
			Fragmented: batch.fragmentedCount,
			'Unique geometries': batch.uniqueGeometries,
			'Exact copies': batch.exactCopies,
			'Unique variants': batch.uniqueVariants,
			'Air share (mean / median)': `${percent(batch.airShare.mean)} / ${percent(batch.airShare.median)}`,
			'Pair TV': measured(batch.pairTV),
			'2×2×2 TV': measured(batch.win2TV),
			'Oblique silhouette IoU': measured(batch.silhouetteIou.oblique),
			'Side silhouette IoU': measured(batch.silhouetteIou.side),
			'Mean silhouette IoU': measured(batch.silhouetteIou.mean),
			'Binary 3D IoU': measured(batch.occupancyIou.binary),
			'Label-exact 3D IoU': measured(batch.occupancyIou.labelExact),
			Diversity: number(batch.diversity.full),
			'Band order accuracy': percent(batch.bandOrderAccuracy),
			'Mean storey TV': number(batch.meanStoreyTV),
			'Best seed': batch.best?.seed ?? '—',
			'Alternate seed': batch.alternate?.seed ?? '—'
		}
	])
);
console.log('TV and IoU are median / best');
console.table(table);
console.log(out);
