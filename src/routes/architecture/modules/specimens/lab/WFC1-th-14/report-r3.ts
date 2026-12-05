import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { axes, fullZone, target, tiles } from './extract';
import { evaluateBatch, mean } from './metrics';
import { overlapBudget } from './overlap-wfc';
import { seeds } from './pair-wfc';
import {
	controlFixedRepresentatives,
	controlFixedRuns,
	controlRuns,
	fixedPlinthCells,
	openedZone,
	overlapFixedRepresentatives,
	overlapFixedRuns,
	overlapRuns,
	pairFixedRepresentatives,
	pairFixedRuns,
	pairRuns
} from './specimens';

function summarize(runs: typeof controlRuns, zoneZ: typeof fullZone) {
	const metrics = evaluateBatch(runs, { zoneZ });
	return {
		...metrics,
		meanStoreyTV: mean(metrics.storeys.flatMap(({ meanTV }) => (meanTV === null ? [] : [meanTV])))
	};
}

function experiment(runs: typeof controlRuns) {
	const full = summarize(runs, fullZone);
	const opened = summarize(runs, openedZone);
	return {
		full,
		opened,
		seeds: full.runStatus.map((status) => {
			const measured = full.perRun.find(({ seed }) => seed === status.seed);
			const openedMeasurement = opened.perRun.find(({ seed }) => seed === status.seed);
			return {
				...status,
				maxZ: measured?.maxZ ?? null,
				solidVoxelCount: measured?.solidVoxelCount ?? null,
				fullBinaryIou: measured?.occupancyIou.binary ?? null,
				openedBinaryIou: openedMeasurement?.occupancyIou.binary ?? null
			};
		})
	};
}

const batches = {
	'ctrl-free': experiment(controlRuns),
	'pair-free': experiment(pairRuns),
	'overlap-free': experiment(overlapRuns),
	'ctrl-fixed': experiment(controlFixedRuns),
	'pair-fixed': experiment(pairFixedRuns),
	'overlap-fixed': experiment(overlapFixedRuns)
};

function summarizeCounts(counts: ReadonlyMap<string, number>) {
	const entries = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	const total = entries.reduce((sum, [, count]) => sum + count, 0);
	return {
		total,
		distinct: counts.size,
		entries: entries.map(([key, count]) => ({ key, count, share: count / total }))
	};
}

const pairs = Object.fromEntries(
	axes.map((axis, i) => [axis, summarizeCounts(target.pairCounts[i])])
);
const patterns = summarizeCounts(target.windowCounts);
const allAirPattern = patterns.entries.find(({ key }) => key === Array(8).fill('air').join(':'));
const rules = {
	seeds,
	...overlapBudget,
	playableGrid: [5, 5, 10],
	paddedGrid: [7, 7, 12],
	windowLattice: [6, 6, 11],
	windowSize: [2, 2, 2],
	boundary: { bottom: 'ground', sidesAndTop: 'air' },
	periodic: false,
	rotationAugmentation: false,
	prng: 'mulberry32',
	tileOrder: tiles,
	tileCounts: target.tileCounts,
	tilePercentages: target.tilePercentages,
	pairs,
	patterns: { ...patterns, allAir: allAirPattern },
	fixedPlinthCells: Object.fromEntries(fixedPlinthCells)
};

const report = {
	round: 3,
	rules,
	metrics: {
		openedZone,
		patternTV:
			'Each observation contains a solid tile. The physical shell is included and observations crossing the zone cut are omitted.',
		geometryIdentity: 'Exact tile labels within the measured zone.',
		diversity: 'Median pairwise 1 minus binary 3D IoU.',
		connectivity: 'Components are evaluated within each zone. Its lowest storey anchors components.'
	},
	selectedSeeds: {
		'ctrl-fixed': controlFixedRepresentatives.median.seed,
		'pair-fixed-best': pairFixedRepresentatives.best.seed,
		'pair-fixed-alt': pairFixedRepresentatives.alternate?.seed ?? null,
		'overlap-fixed-best': overlapFixedRepresentatives.best.seed,
		'overlap-fixed-alt': overlapFixedRepresentatives.alternate?.seed ?? null
	},
	...batches
};

const out =
	process.argv[2] ??
	'/home/david/.t3/userdata/attachments/architektur-186/shots/rapid-prototype/WFC1-th-14/r3-metrics.json';
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(report, null, 2) + '\n');

const number = (value: number | null) => (value === null ? '—' : value.toFixed(3));
const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);
const measured = ({ median, best }: { median: number | null; best: number | null }) =>
	`${number(median)} / ${number(best)}`;
const shares = (values: (number | null)[]) => values.map(percent).join(' / ');

console.table(
	tiles.map((tile) => ({
		tile,
		count: rules.tileCounts[tile],
		percent: rules.tilePercentages[tile]
	}))
);
console.table(
	Object.entries(pairs).flatMap(([axis, { total, distinct, entries }]) =>
		entries.map(({ key, count, share }) => ({
			axis,
			distinct,
			total,
			transition: key,
			count,
			share: percent(share)
		}))
	)
);
console.log(`${patterns.distinct} distinct patterns across ${patterns.total} windows`);
console.table(
	patterns.entries.slice(0, 8).map((entry) => ({ ...entry, share: percent(entry.share) }))
);
console.log(`Storey role shares in order ${tiles.join(' / ')}`);
console.table(
	batches['ctrl-free'].full.storeys.map(({ z, target }) => ({
		z,
		'th-14': shares(target),
		...Object.fromEntries(
			Object.entries(batches).map(([name, { full }]) => [name, shares(full.storeys[z].meanShares)])
		)
	}))
);
console.log('TV and IoU are median / best');
console.table(
	Object.entries(batches).flatMap(([arm, { full, opened }]) =>
		[full, opened].map((metrics) => ({
			arm,
			zone: metrics.zoneZ?.join('–'),
			valid: `${metrics.valid}/${metrics.runCount}`,
			contradictions: metrics.contradictions.total,
			budgetAborts: metrics.budgetAborts.total,
			empty: metrics.emptyCount,
			fragmented: metrics.fragmentedCount,
			unique: metrics.uniqueGeometries,
			copies: metrics.exactCopies,
			variants: metrics.uniqueVariants,
			air: percent(metrics.airShare.median),
			pairTV: measured(metrics.pairTV),
			win2TV: measured(metrics.win2TV),
			silhouetteIou: measured(metrics.silhouetteIou.mean),
			binaryIou: measured(metrics.occupancyIou.binary),
			labelIou: measured(metrics.occupancyIou.labelExact),
			diversity: number(metrics.diversity.zone),
			bandOrder: percent(metrics.bandOrderAccuracy),
			storeyTV: number(metrics.meanStoreyTV)
		}))
	)
);
for (const arm of ['overlap-free', 'overlap-fixed', 'pair-fixed'] as const) {
	console.log(arm);
	console.table(batches[arm].seeds);
}
console.log(report.selectedSeeds);
console.log(out);
