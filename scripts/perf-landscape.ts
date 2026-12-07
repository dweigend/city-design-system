import { execFileSync } from 'node:child_process';
import { cpus, loadavg, release } from 'node:os';
import { measureRiver } from '../src/lib/domain/river-metrics';
import {
	surveyDefaults,
	surveyValley,
	Valley,
	valleyParams,
	type ValleyCatchment,
	type ValleySettings
} from '../src/lib/domain/valley';
import {
	createValleyProjector,
	readValleyKpis,
	type ValleyProjectionStage
} from '../src/lib/scene/valley-projection';
import { round } from './perf/host';

const warmupRuns = 2;
const measuredRuns = 10;
const runoffAfterChange = 1.5;
const surveyNodes = (Math.ceil(surveyDefaults.sideM / surveyDefaults.spacingM) + 1) ** 2;
const coordinatesPerStroke = 6; // Two XYZ endpoints per explicit stroke segment.
const stages = [
	'Valley',
	'projectValley',
	'measureRiver',
	'liveKpis',
	'total',
	'surveyValley'
] as const;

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

function measureLandscape(
	{ seed, parameters: { relief, sinuosity, runoff } }: Scenario,
	project: ReturnType<typeof createValleyProjector>,
	prepared?: ValleyCatchment
) {
	const start = performance.now();
	const catchment = prepared ?? Valley.createCatchment({ seed, parameters: { relief, sinuosity } });
	const valley = catchment.create(runoff);
	const generated = performance.now();
	const projectionMs = {} as Record<ValleyProjectionStage, number>;
	const projection = project(valley, undefined, (stage, ms) => {
		projectionMs[stage] = ms;
	});
	const projected = performance.now();
	const { course } = valley;
	measureRiver({ ...course, xy: projection.reach }, course.xy);
	const measured = performance.now();
	const kpis = readValleyKpis(projection);
	const ready = performance.now();
	const survey = surveyValley(valley);
	const surveyed = performance.now();

	const field = projection.drawables.find((drawable) => drawable.terrainField)?.terrainField;
	if (!field) throw new Error('Expected /landscape to produce a terrain field');
	const strokeCount = projection.drawables.reduce(
		(count, { strokeSegments }) => count + (strokeSegments?.length ?? 0) / coordinatesPerStroke,
		0
	);

	return {
		catchment,
		projectionMs,
		timingsMs: {
			Valley: generated - start,
			projectValley: projected - generated,
			measureRiver: measured - projected,
			liveKpis: ready - measured,
			total: ready - start,
			surveyValley: surveyed - ready
		},
		output: {
			triangleCount: projection.triangleCount,
			strokeCount,
			terrainField: { columns: field.columns, rows: field.rows, bytes: field.samples.byteLength },
			surveyNodes,
			liveKpis: kpis,
			surveyLakeAreaM2: survey.lakeArea
		}
	};
}

type LandscapeSample = Omit<ReturnType<typeof measureLandscape>, 'catchment'>;

function summarize(samples: number[]) {
	const sorted = samples.toSorted((a, b) => a - b);
	const nearestRank = (fraction: number) => sorted[Math.ceil(fraction * sorted.length) - 1];
	return {
		p50: round(nearestRank(0.5)),
		p95: round(nearestRank(0.95)),
		mean: round(samples.reduce((sum, sample) => sum + sample, 0) / samples.length)
	};
}

function reportRun(input: Scenario, runoffBefore: number | null, samples: LandscapeSample[]) {
	return {
		...input,
		runoffBefore,
		timingsMs: Object.fromEntries(
			stages.map((stage) => [stage, summarize(samples.map(({ timingsMs }) => timingsMs[stage]))])
		),
		projectionMs: Object.fromEntries(
			(Object.keys(samples[0].projectionMs) as ValleyProjectionStage[]).map((stage) => [
				stage,
				summarize(samples.map(({ projectionMs }) => projectionMs[stage]))
			])
		),
		output: samples[0].output
	};
}

function benchmarkScenario(scenario: Scenario) {
	const changed = {
		...scenario,
		parameters: { ...scenario.parameters, runoff: runoffAfterChange }
	};
	const baselineSamples: LandscapeSample[] = [];
	const changedSamples: LandscapeSample[] = [];
	for (let run = 0; run < warmupRuns + measuredRuns; run++) {
		// Prepare the original inputs before measuring a slider change on the same seed.
		const project = createValleyProjector();
		const { catchment, ...baseline } = measureLandscape(scenario, project);
		const { timingsMs, projectionMs, output } = measureLandscape(changed, project, catchment);
		if (run < warmupRuns) continue;
		baselineSamples.push(baseline);
		changedSamples.push({ timingsMs, projectionMs, output });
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
	console.log('/landscape preparation (headless)');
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
		runs.flatMap((run) =>
			Object.entries(run.projectionMs).map(([stage, stats]) => ({
				scenario: label(run),
				stage,
				...stats
			}))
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
			lakeAreaM2: round(output.liveKpis.lakeArea),
			surveyLakeAreaM2: output.surveyLakeAreaM2
		}))
	);
}
