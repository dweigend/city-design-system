import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { readHouseBearings } from './bear-phase';
import { buildHouse, runHouseBodyPhase } from './build-house';
import { houseStructures, typologyIds, type HouseDocument } from './contract';
import { createHouseDocument } from './documents';
import { runDressPhase } from './dress-phase';
import { createHouseBuildContext } from './site-context';
import { createDressStream, createHouseStream } from './streams';
import { listTestHouseFixtures } from './test-support-houses';

const fixtureSeed = 7;
const warmupBatches = 2;
const timedBatches = 5;
const staticsIterations = 100;

type Measurement = Readonly<{ id: string; run: () => void }>;

function readStatistics(samples: readonly number[]) {
	const ordered = samples.toSorted((first, second) => first - second);
	const middle = Math.floor(ordered.length / 2);
	const median =
		ordered.length % 2 === 0 ? (ordered[middle - 1] + ordered[middle]) / 2 : ordered[middle];
	return { median, p95: ordered[Math.ceil(ordered.length * 0.95) - 1] };
}

function measureBatch(run: () => void, iterations: number) {
	const start = performance.now();
	for (let iteration = 0; iteration < iterations; iteration++) run();
	return (performance.now() - start) / iterations;
}

function report(label: string, measurements: readonly Measurement[], iterations = 1) {
	const samples = measurements.map((): number[] => []);
	for (let batch = 0; batch < warmupBatches + timedBatches; batch++)
		for (const [index, { run }] of measurements.entries()) {
			const duration = measureBatch(run, iterations);
			if (batch >= warmupBatches) samples[index].push(duration);
		}
	for (const [index, { id }] of measurements.entries())
		console.log(label, id, JSON.stringify(readStatistics(samples[index])));
	console.log(label, 'all', JSON.stringify(readStatistics(samples.flat())));
}

function readContext(document: HouseDocument) {
	const scene = {
		version: 'scene/1',
		seed: fixtureSeed,
		highestHouseNumber: 1,
		houses: [document]
	} as const;
	return createHouseBuildContext(scene, document.id);
}

function prepareBuilds(): Measurement[] {
	return listTestHouseFixtures().map(({ id, document }) => {
		const context = readContext(document);
		return {
			id,
			run: () => {
				buildHouse(document, context);
			}
		};
	});
}

function prepareStatics(): Measurement[] {
	return typologyIds.flatMap((typology) =>
		houseStructures.map((structure) => {
			const document = createHouseDocument({
				seed: fixtureSeed,
				settings: { typology, structure }
			});
			const context = readContext(document);
			const random = createHouseStream(document);
			const body = runHouseBodyPhase(document, context, random);
			const dress = runDressPhase(document, context, body, createDressStream(document, random));
			return {
				id: `${typology}/${structure}`,
				run() {
					const { site, layout, loadCase } = readHouseBearings(document, context, body);
					const loaded = readLoadedStructure(loadCase, layout, site, dress.deadLoads);
					readStructuralChecks(loaded);
				}
			};
		})
	);
}

// Run with heavy-slot --exclusive -- bun src/lib/world/house/test-support-performance.evidence.ts.
if (import.meta.main) {
	report('build ms/house', prepareBuilds());
	report('statics ms/house', prepareStatics(), staticsIterations);
}
