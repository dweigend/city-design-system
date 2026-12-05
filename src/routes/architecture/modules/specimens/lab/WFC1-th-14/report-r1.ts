import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { axes, target, tiles } from './extract';
import { evaluateBatch } from './metrics';
import { controlRuns, pairRuns, selectRepresentatives } from './specimens';

const sum = (counts: Map<string, number>) =>
	[...counts.values()].reduce((total, count) => total + count, 0);
const extracted = {
	tileOrder: tiles,
	tileCounts: target.tileCounts,
	tilePercentages: target.tilePercentages,
	directedPairs: Object.fromEntries(
		axes.map((axis, i) => {
			const counts = target.pairCounts[i];
			const total = sum(counts);
			return [
				axis,
				{
					total,
					unique: counts.size,
					transitions: Object.fromEntries(
						[...counts].map(([key, count]) => [key, { count, percentage: (100 * count) / total }])
					)
				}
			];
		})
	),
	windows2x2x2: { total: sum(target.windowCounts), unique: target.windowCounts.size }
};

const experiment = (runs: typeof controlRuns, pick: 'median' | 'best') => {
	const { best, median, alternate, medianIou } = selectRepresentatives(runs);
	const summary = ({ seed, iou }: typeof best) => ({ seed, iou });
	return {
		representative: summary(pick === 'best' ? best : median),
		best: summary(best),
		median: summary(median),
		medianIou,
		alternate: alternate ? summary(alternate) : null,
		...evaluateBatch(runs)
	};
};

const report = {
	extracted,
	'ctrl-free': experiment(controlRuns, 'median'),
	'pair-free': experiment(pairRuns, 'best')
};
const out =
	process.argv[2] ??
	'/home/david/.t3/userdata/attachments/architektur-186/shots/rapid-prototype/WFC1-th-14/r1-metrics.json';
const json = JSON.stringify(report, null, 2);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, json + '\n');
console.log(json);
