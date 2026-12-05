import { randomHouse } from '../../../config/architecture-growth';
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
import { createAddressSpaceRunner, type AddressSpaceParameters } from './address-space';
import { readAddressStoreyCap } from './address-budget';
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

/** The sandbox plan and sizing contract used to generate a detached house. */
export type RandomHouseOptions = Readonly<{
	createPlan: (grid: Grid, subdivision?: ParcelSubdivision) => PlanInput;
	sizing: ArchitectureSizing;
	limits: Readonly<{ cells: number; storeys: number }>;
	fallbackGrid: Grid;
}>;

/** Normalizes decimal integers modulo 2³² and maps text through Random's keyed UTF-16 hash.
 * Whitespace at either end is ignored. The resulting word can be entered directly as a seed. */
export function normalizeHouseSeed(seed: string): number {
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
	const grid = sample(random, planGridChoices);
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
export function generateRandomHouse(seed: string, options: RandomHouseOptions): RandomHouse {
	const word = normalizeHouseSeed(seed);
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
