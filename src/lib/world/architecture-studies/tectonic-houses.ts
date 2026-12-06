import { defaults } from '../../../config/tectonic-studies';
import type { NodeExecutionContext } from '../../core/dataflow';
import type { ModulePassport } from '../../domain/module-body';
import type { BodyExtensionNode } from '../architecture-graph';
import { roofBasin, roofWaterPassport, defaultRoofStorage } from './tectonic-basin';
import {
	carvedMonolith,
	hallAndTower,
	hallRoofFrames,
	plugInTower,
	polarCluster
} from './tectonic-clusters';
import { floorToRoof, foldedEnvelope } from './tectonic-fold';
import { circulationPair, dockedSpindle, mergeStepped } from './tectonic-grid';
import { layeredStair } from './tectonic-layered';
import { nestedHouse } from './tectonic-nesting';
import { body, half, origin, round, unit } from './tectonic-parts';
import { runTectonic, type TectonicRecipe } from './tectonic-run';
import { createTectonicSite, type TectonicSite } from './tectonic-site';
import type { TectonicBindings } from './tectonic-bindings';
import type { TestHouseId } from './tectonic-sheets';
import {
	drumAndHead,
	gantryDecks,
	hangingFrame,
	orthogonalStack,
	podGroup
} from './tectonic-support';
import { studyDraw } from './study-recipe';

export type TestHouseParameters = Readonly<{
	storeyM?: number;
	/** Multiplier on free module width, drawn from the seed when unset. */
	widthRatio?: number;
	/** Overrides the water passport on infrastructure-bearing houses. */
	passport?: ModulePassport;
	storageId?: string;
}>;

type Inputs = Readonly<{
	site: TectonicSite;
	width: number;
	ratio: number;
	params: TestHouseParameters;
	storeys: number;
}>;

const bay = defaults.moduleM;
const bodyRecipe = (bodyOperations: readonly BodyExtensionNode[]): TectonicRecipe => ({
	bodyOperations
});
const ground = /* Exact arithmetic: ground elevation. */ 0;
const flankVolume = (width: number, heightM: number) =>
	body(
		'flank-volume',
		[-defaults.groupSpacingM - defaults.edgeMarginM - bay * defaults.spanVariation, -bay, ground],
		[width, bay, heightM],
		{ profile: round }
	);

const recipes: Record<TestHouseId, (input: Inputs) => TectonicRecipe> = {
	'th-01': ({ site, storeys }) => mergeStepped(site, storeys),
	'th-02': ({ width }) => bodyRecipe(polarCluster(width, false)),
	'th-03': ({ width }) => bodyRecipe(podGroup(width, 'drums')),
	'th-04': ({ width }) => bodyRecipe([foldedEnvelope(width), flankVolume(width, bay + width)]),
	'th-05': ({ width }) => bodyRecipe(polarCluster(width, true)),
	'th-06': ({ site, storeys }) => circulationPair(site, storeys, 'tube'),
	'th-07': ({ width }) =>
		bodyRecipe([
			...podGroup(width, 'shaft'),
			body('central-shaft', origin, [bay, bay, defaults.groupSpacingM])
		]),
	'th-08': ({ width }) => bodyRecipe(drumAndHead(width)),
	'th-09': ({ site, storeys }) => circulationPair(site, storeys, 'deck'),
	'th-10': ({ width }) => bodyRecipe(podGroup(width, 'capsules')),
	'th-11': ({ width }) =>
		bodyRecipe([...carvedMonolith(width, 'arch'), flankVolume(width, bay * half)]),
	'th-12': ({ site, ratio }) => nestedHouse(site, ratio, false),
	'th-13': ({ width }) => bodyRecipe(plugInTower(width)),
	'th-14': ({ site }) => layeredStair(site),
	'th-15': ({ site, ratio }) => nestedHouse(site, ratio, true),
	'th-16': ({ width }) => bodyRecipe(carvedMonolith(width, 'court')),
	'th-17': ({ width }) => bodyRecipe(gantryDecks(width)),
	'th-18': ({ width }) => ({ bodyOperations: hallAndTower(width), bodyFrames: hallRoofFrames() }),
	'th-19': ({ width }) => bodyRecipe(carvedMonolith(width, 'arch')),
	'th-20': ({ width }) => bodyRecipe(orthogonalStack(width)),
	'th-21': ({ width }) => bodyRecipe([floorToRoof(width)]),
	'th-22': ({ width }) => bodyRecipe(carvedMonolith(width, 'shaft')),
	'th-23': ({ site, ratio, params }) =>
		bodyRecipe(
			roofBasin(
				params.passport ?? roofWaterPassport(defaults.waterCapacityM3 * ratio),
				params.storageId ?? defaultRoofStorage,
				site.addressSpace.sizing.levelHeightM
			)
		),
	'th-24': ({ site }) => dockedSpindle(site, true),
	'th-25': ({ width }) => bodyRecipe(hangingFrame(width)),
	'th-26': ({ site, storeys }) => circulationPair(site, storeys, 'straight'),
	'th-27': ({ width }) => bodyRecipe([foldedEnvelope(width)])
};

export type HouseChoices = TestHouseParameters & Readonly<{ id: TestHouseId }>;

const specialRise: Partial<Record<TestHouseId, number>> = {
	'th-06': defaults.hallStoreyM,
	'th-09': defaults.hallStoreyM,
	'th-12': defaults.nestingStoreyM,
	'th-15': defaults.nestingStoreyM,
	'th-24': defaults.stairStoreyM
};

const fixedLevels: Partial<Record<TestHouseId, number>> = {
	'th-14': defaults.stairProofStoreys,
	'th-24': defaults.spindleStoreys
};

export function resolveTestHouse(
	{ id, ...params }: HouseChoices,
	context: NodeExecutionContext,
	{ plan, occupancy }: TectonicBindings
) {
	if (!Object.hasOwn(recipes, id)) throw new RangeError(`Unknown test house ${id}`);
	const draw = (field: string) => studyDraw(context, context.runKey.generatorVersion, field, id);
	const ratio = params.widthRatio ?? unit + defaults.spanVariation * draw('width').number();
	if (!Number.isFinite(ratio) || ratio <= 0) throw new RangeError('Width ratio must be positive');
	const [min, max] = defaults.studyStoreyRange;
	const storeys = draw('storeys').number({ min, max: max + unit, integer: true });
	const rise = specialRise[id];
	const levelHeightM =
		params.storeyM ??
		(rise === undefined
			? defaults.storeyM + defaults.storeyVariationM * draw('storey').number()
			: rise + defaults.stairVariationM * draw('special-rise').number());
	const site = createTectonicSite(
		context.runKey.seed,
		levelHeightM,
		fixedLevels[id] ?? storeys,
		plan
	);
	const recipe = recipes[id]({ site, width: bay * ratio, ratio, params, storeys });
	return runTectonic(context.runKey.seed, site, {
		...recipe,
		occupancy: new Map([...(recipe.occupancy ?? []), ...(occupancy ?? [])])
	});
}
