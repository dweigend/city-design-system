import { execFileSync } from 'node:child_process';
import { cpus, loadavg, release } from 'node:os';
import { measureRiver } from '../src/lib/domain/river-metrics';
import {
	surveyDefaults,
	surveyValley,
	Valley,
	valleyParams,
	type ValleySettings
} from '../src/lib/domain/valley';
import { projectValley } from '../src/lib/scene/valley-projection';
import { round } from './perf/host';

const warmupRuns = 2;
const measuredRuns = 10;
const runoffAfterChange = 1.5;
const surveyNodes = (Math.ceil(surveyDefaults.sideM / surveyDefaults.spacingM) + 1) ** 2;
const coordinatesPerStroke = 6; // Two XYZ endpoints per explicit stroke segment.
const stages = ['Valley.create', 'projectValley', 'measureRiver', 'surveyValley', 'total'] as const;

type Scenario = { name: string; seed: number; parameters: ValleySettings };

const defaultParameters = {
	sinuosity: valleyParams.sinuosity.default,
	relief: valleyParams.relief.default,
	runoff: valleyParams.runoff.default
};
// Match the initial state and the Side-lake example link in /landscape.
const scenarios: Scenario[] = [
	{ name: 'Default', seed: 1201, parameters: defaultParameters },
	{ name: 'Side-lake', seed: 42, parameters: { ...defaultParameters, relief: 1 } }
];

function git(...args: string[]) {
	return execFileSync('git', args, { cwd: import.meta.dir, encoding: 'utf8' }).trim();
}

function measureLandscape({ seed, parameters }: Scenario) {
	const start = performance.now();
	const valley = Valley.create({ seed, parameters });
	const generated = performance.now();
	const projection = projectValley(valley);
	const projected = performance.now();
	const { course } = valley;
	measureRiver({ ...course, xy: projection.reach }, course.xy);
	const measured = performance.now();
	const survey = surveyValley(valley);
	const surveyed = performance.now();

	const field = projection.drawables.find((drawable) => drawable.terrainField)?.terrainField;
	if (!field) throw new Error('Expected /landscape to produce a terrain field');
	const strokeCount = projection.drawables.reduce(
		(count, { strokeSegments }) => count + (strokeSegments?.length ?? 0) / coordinatesPerStroke,
		0
	);

	return {
		timingsMs: {
			'Valley.create': generated - start,
			projectValley: projected - generated,
			measureRiver: measured - projected,
			surveyValley: surveyed - measured,
			total: surveyed - start
		},
		output: {
			triangleCount: projection.triangleCount,
			strokeCount,
			terrainField: { columns: field.columns, rows: field.rows, bytes: field.samples.byteLength },
			surveyNodes,
			lakeAreaM2: survey.lakeArea
		}
	};
}

function summarize(samples: number[]) {
	const sorted = samples.toSorted((a, b) => a - b);
	const nearestRank = (fraction: number) => sorted[Math.ceil(fraction * sorted.length) - 1];
	return {
		p50: round(nearestRank(0.5)),
		p95: round(nearestRank(0.95)),
		mean: round(samples.reduce((sum, sample) => sum + sample, 0) / samples.length)
	};
}

function reportRun(
	input: Scenario,
	runoffBefore: number | null,
	samples: ReturnType<typeof measureLandscape>[]
) {
	return {
		...input,
		runoffBefore,
		timingsMs: Object.fromEntries(
			stages.map((stage) => [stage, summarize(samples.map(({ timingsMs }) => timingsMs[stage]))])
		),
		output: samples[0].output
	};
}

function benchmarkScenario(scenario: Scenario) {
	const changed = {
		...scenario,
		parameters: { ...scenario.parameters, runoff: runoffAfterChange }
	};
	const baselineSamples = [];
	const changedSamples = [];
	for (let run = 0; run < warmupRuns + measuredRuns; run++) {
		// Prepare the original inputs before measuring a slider change on the same seed.
		const baseline = measureLandscape(scenario);
		const afterChange = measureLandscape(changed);
		if (run < warmupRuns) continue;
		baselineSamples.push(baseline);
		changedSamples.push(afterChange);
	}
	return [
		reportRun(scenario, null, baselineSamples),
		reportRun(changed, scenario.parameters.runoff, changedSamples)
	];
}

const args = process.argv.slice(2).filter((arg) => arg !== '--');
if (args.length > 1 || args.some((arg) => arg !== '--json'))
	throw new Error('Usage: bun run perf:landscape -- [--json]');

const metadata = {
	gitRevision: git('rev-parse', 'HEAD'),
	dirty: git('status', '--porcelain') !== '',
	cpu: cpus()[0]?.model ?? 'unknown',
	os: `${process.platform} ${release()} (${process.arch})`,
	bun: Bun.version,
	loadAverageBefore: loadavg(),
	warmupRuns,
	measuredRuns,
	timer: 'performance.now() wall time in ms, rounded to 0.01 ms',
	percentile: 'nearest rank: ceil(p * n)',
	terrainFieldMemory: 'typed array byteLength'
};
const runs = scenarios.flatMap(benchmarkScenario);

if (args.includes('--json')) {
	console.log(JSON.stringify({ metadata, runs }, null, 2));
} else {
	console.log('/landscape preparation baseline (headless)');
	console.log(JSON.stringify(metadata, null, 2));
	const label = ({ name, parameters, runoffBefore }: Scenario & { runoffBefore: number | null }) =>
		runoffBefore === null ? name : `${name} (runoff ${runoffBefore} → ${parameters.runoff})`;
	for (const run of runs) {
		console.log(`${label(run)}: seed ${run.seed}, ${JSON.stringify(run.parameters)}`);
	}
	console.table(
		runs.flatMap((run) =>
			stages.map((stage) => ({ scenario: label(run), stage, ...run.timingsMs[stage] }))
		)
	);
	console.table(
		runs.map(({ output, ...run }) => ({
			scenario: label(run),
			triangles: output.triangleCount,
			strokes: output.strokeCount,
			field: `${output.terrainField.columns} × ${output.terrainField.rows}`,
			fieldBytes: output.terrainField.bytes,
			surveyNodes: output.surveyNodes,
			lakeAreaM2: output.lakeAreaM2
		}))
	);
}
