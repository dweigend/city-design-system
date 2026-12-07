import { graphDefaults } from '../architecture-graph';
import { randomHouse } from '../../../config/architecture-growth';
import { defaults, defaultPlanGrid } from '../../../config/module-study';
import type { Op } from '../../core/dataflow';
import { bearOp } from '../architecture-graph';
import { invalidStudyRevision, studyVersion } from './study-recipe';
import { createStudyPlan, studySizing } from './study-site';
import { required } from '../../core/invariant';
import { Random, uint32Limit } from '../../core/random';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ArchitectureSizing,
	type ParcelSubdivision,
	type PlanInput
} from '../architecture-site';
import {
	addressSpaceOp,
	createAddressSpaceRunner,
	type AddressSpaceParameters
} from '../architecture-graph';
import { readAddressStoreyCap } from '../architecture-graph';
import { readHouse } from './house-bearing';
import { drawAnchor, drawFootprint } from './house-footprint';

const version = 'random-house/1';
const initialModuleId = /* Exact arithmetic: generated IDs start at m1. */ 1;
const noGrowth = /* Exact arithmetic: zero steps passes the manual fill through. */ 0;
const fallbackStoreys = /* Exact arithmetic: the fallback occupies only grade. */ 1;
const fallbackColumns = /* Exact arithmetic: the fallback occupies only the anchor bay. */ 1;
const forms = [
	{ storeys: randomHouse.compactStoreys, columns: randomHouse.compactColumns },
	{ storeys: randomHouse.clusterStoreys, columns: randomHouse.clusterColumns },
	{ storeys: randomHouse.towerStoreys }
] as const;

type Grid = (typeof planGridChoices)[number]['id'];
type Lattice = (typeof latticeChoices)[number];

// random-house/1 samples by index. Both the length and order are part of the seeded recipe.
const versionOneGrids = (
	[
		'organic',
		'square',
		'hex',
		'triangle',
		'bands',
		'contour',
		'polar',
		'voronoi',
		'free-quad',
		'corner-quad',
		'frontage-strip'
	] as const satisfies readonly Grid[]
).map((id) =>
	required(
		planGridChoices.find((choice) => choice.id === id),
		'random-house/1 plan grid'
	)
);

/** The sandbox plan and sizing contract used to generate a detached house. */
export type RandomHouseOptions = Readonly<{
	createPlan: (grid: Grid, subdivision?: ParcelSubdivision) => PlanInput;
	sizing: ArchitectureSizing;
	limits: Readonly<{ cells: number; storeys: number }>;
	fallbackGrid: Grid;
}>;

/** Normalizes decimal integers modulo 2³² and maps text through Random's keyed UTF-16 hash.
 * Whitespace at either end is ignored. The resulting word can be entered directly as a seed. */
export function readHouseSeed(seed: string): number {
	const key = seed.trim();
	return /^[+-]?\d+$/.test(key)
		? Number(BigInt(key) % BigInt(uint32Limit)) >>> 0
		: Random.create().derive(key).seed;
}

function sample<T>(random: Random, items: readonly T[]): T {
	return required(random.sample(items)[0], 'random house choice');
}

function drawInteger(random: Random, [min, max]: readonly [number, number]) {
	return random.number({ min, max: max + 1, integer: true });
}

function drawPlan(random: Random) {
	const grid = sample(random, versionOneGrids);
	const lattice = sample(random, latticeChoices);
	const subdivide = random.number() < randomHouse.subdivisionChance;
	const subdivision = sample(random, parcelSubdivisionChoices);
	return {
		grid: grid.id,
		lattice,
		subdivision: grid.kind === 'carrier' && subdivide ? subdivision : undefined
	};
}

function readSite(
	options: RandomHouseOptions,
	choice: Readonly<{ grid: Grid; lattice: Lattice; subdivision?: ParcelSubdivision }>,
	request: Readonly<{ storeys: number; basement: boolean }>,
	minimum: number
) {
	const plan = options.createPlan(choice.grid, choice.subdivision);
	const address = createAddressSpaceRunner();
	const parameters: AddressSpaceParameters = {
		lattice: choice.lattice,
		sizing: options.sizing,
		basement: request.basement
	};
	const cap = readAddressStoreyCap(plan, parameters, options.limits, address);
	if (cap === undefined || cap < minimum) return;
	const storeys = Math.min(request.storeys, cap);
	const addressed = address(plan, { ...parameters, storeys });
	if (!addressed.ok || addressed.value.space.cells.length > options.limits.cells) return;
	return { ...choice, ...request, plan, site: addressed.value, storeys, cap };
}

/** Detached address, graph inputs and evaluated load case of one generated house. */
export type RandomHouse = NonNullable<ReturnType<typeof readSite>> &
	NonNullable<ReturnType<typeof readHouse>> &
	Readonly<{ suggestions: boolean; seed: number; version: typeof version }>;

/** Generates a founded house for the given seed and sandbox site options. The versioned stream
 * draws form then height, ordered plan choices, then basement, system and suggestions.
 * The footprint and connections use separate keyed streams. Repairs draw from fresh copies
 * of those streams, so retries do not advance other choices. The host must supply a fallback
 * grid that can address and support one box bay at grade within its budget. */
export function buildRandomHouse(seed: string, options: RandomHouseOptions): RandomHouse {
	return buildHouse(readHouseSeed(seed), options);
}

function buildHouse(word: number, options: RandomHouseOptions): RandomHouse {
	const random = Random.create({ seed: word }).derive(version);
	const form = sample(random, forms);
	const storeys = drawInteger(random, form.storeys);
	const choice = drawPlan(random);
	const basement = random.number() < randomHouse.basementChance;
	const system = random.number() < randomHouse.stackChance ? 'stack' : 'frame';
	const suggestions = random.number() < randomHouse.suggestionsChance;
	const settings = { system, suggestions } as const;

	const footprint = random.derive('footprint');
	const connections = random.derive('connections');
	const branchStoreys = drawInteger(random.derive('podium'), randomHouse.towerBranchStoreys);
	const empty = { occupancy: new Map(), counter: initialModuleId };
	const choices = [
		choice,
		...(choice.lattice === 'box' ? [] : [{ ...choice, lattice: 'box' as const }]),
		{ grid: options.fallbackGrid, lattice: 'box' as const }
	];
	for (const candidate of choices) {
		const addressed = readSite(options, candidate, { storeys, basement }, form.storeys[0]);
		if (!addressed) continue;
		const { site } = addressed;
		const random = footprint.copy();
		const anchor = drawAnchor(site, random);
		const house =
			'columns' in form
				? readHouse(
						site,
						drawFootprint(
							site,
							anchor,
							drawInteger(random, form.columns),
							addressed.storeys,
							random
						),
						{ steps: noGrowth, branchStoreys },
						settings,
						connections.copy()
					)
				: readHouse(
						site,
						empty,
						{ steps: addressed.storeys, branchStoreys, anchor: anchor.planCellId },
						settings,
						connections.copy()
					);
		if (house) return { ...addressed, ...house, suggestions, seed: word, version };
	}

	// A single box bay from grade is the bounded last resort for a restricted site.
	const addressed = required(
		readSite(
			options,
			{ grid: options.fallbackGrid, lattice: 'box' },
			{ storeys: fallbackStoreys, basement: false },
			fallbackStoreys
		),
		'random house fallback site'
	);
	const randomFootprint = footprint.copy();
	const anchor = drawAnchor(addressed.site, randomFootprint);
	const house = required(
		readHouse(
			addressed.site,
			drawFootprint(addressed.site, anchor, fallbackColumns, addressed.storeys, randomFootprint),
			{ steps: noGrowth, branchStoreys },
			settings,
			connections.copy()
		),
		'random house fallback bearings'
	);
	return { ...addressed, ...house, suggestions, seed: word, version };
}

const studyHouseOptions: RandomHouseOptions = {
	createPlan: (grid, subdivision) => createStudyPlan(grid, undefined, subdivision),
	sizing: studySizing,
	limits: { cells: defaults.maxAddressCells, storeys: graphDefaults.maxStoreys },
	fallbackGrid: defaultPlanGrid
};

function saveHouse({ site, run, ...house }: RandomHouse) {
	return {
		...house,
		site: addressSpaceOp.checkpoint.save(site),
		run: { ...run, graph: bearOp.checkpoint.save(run).graph }
	};
}

export const randomHouseOp = {
	id: 'random-house' as const,
	version: '2',
	ports: { inputs: [], outputs: ['house'] },
	portSpecs: { inputs: [], outputs: [{ name: 'house', kind: 'random-house' }] },
	run: () => ({
		ok: false,
		code: 'missing-seed',
		message: 'A generated house needs its graph seed'
	}),
	runWithContext(_, params, { runKey }) {
		if (params?.version !== studyVersion)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned random house parameters'
			};
		if (params.configRevision !== randomHouseConfigRevision) return invalidStudyRevision();
		// random-house/1 predates the graph. Use the evaluator's normalized seed with the frozen
		// legacy derivation so the saved recipe and every published seed retain their identity.
		return { ok: true, value: buildHouse(runKey.seed, studyHouseOptions) };
	},
	checkpoint: {
		save: saveHouse,
		restore(snapshot) {
			const { site, run, ...house } = snapshot as ReturnType<typeof saveHouse>;
			return {
				...house,
				site: addressSpaceOp.checkpoint.restore(site),
				run: { ...run, graph: bearOp.checkpoint.restore(run).graph }
			};
		}
	}
} satisfies Op<undefined, RandomHouse, { version: typeof studyVersion; configRevision: string }>;

export const randomHouseConfigRevision = JSON.stringify([
	randomHouse,
	defaults,
	graphDefaults,
	defaultPlanGrid
]);
