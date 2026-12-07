import { encodeKey } from '../../core/ref';
import {
	buildDivideTissue,
	buildForageNetwork,
	buildReachForLight,
	buildRootDown,
	buildSproutSpiral,
	readRelayVacancy,
	validateForageParams,
	validateForageSite,
	validateGrowthCell,
	validateLightSite,
	validateReachLength,
	validateRootSeat,
	validateSproutDimensions,
	validateSproutSite,
	validateTissueRatio,
	type ForageSite,
	type GrowthCell,
	type LightSite,
	type RootSeat,
	type SproutSite
} from '../organic-growth';
import { type buildSubsurfaceSite, readSiteColumn } from '../subsurface-site';
import { createFrontierOp, type FrontierParameters } from './frontier-op';

type Site = ReturnType<typeof buildSubsurfaceSite>;
type Progress<F> = Readonly<{ stepsUsed: number; remaining: readonly F[] }>;
type WithResult<F, N extends string, V> = Readonly<
	Record<N, readonly V[]> & { progress: Progress<F> }
>;
type RootCore = ReturnType<typeof buildRootDown>;

const sitePort = { name: 'site', kind: 'subsurface-site' } as const;
const progressPort = { name: 'progress', kind: 'organic-progress' } as const;
const address = (item: Readonly<{ address: string }>) => item.address;

type RootOutput = WithResult<RootSeat, 'cores', RootCore> & Pick<RootCore, 'parts' | 'obstacles'>;
export const rootDownOp = createFrontierOp<Site, RootSeat, readonly RootCore[], RootOutput>()(
	'root-down',
	{
		inputs: [sitePort],
		outputs: [
			{ name: 'cores', kind: 'root-cores' },
			{ name: 'parts', kind: 'parts' },
			{ name: 'obstacles', kind: 'subsurface-obstacles' },
			progressPort
		],
		start: () => [],
		key: address,
		validate: (seat) => validateRootSeat(seat),
		step: (state, seat, site) => {
			const [x, y] = seat.position;
			const core = buildRootDown(seat, readSiteColumn(site, [x, y]), [
				...site.obstacles,
				...state.flatMap(({ obstacles }) => obstacles)
			]);
			return [...state, core];
		},
		finish: (cores, progress) => ({
			cores,
			parts: cores.flatMap(({ parts }) => parts),
			obstacles: cores.flatMap(({ obstacles }) => obstacles),
			progress
		})
	}
);

type Daughter = ReturnType<typeof buildDivideTissue>[number];
type TissueParams = FrontierParameters<GrowthCell> & Readonly<{ ratio?: number }>;
export const divideTissueOp = createFrontierOp<
	undefined,
	GrowthCell,
	readonly Daughter[],
	WithResult<GrowthCell, 'cells', Daughter>,
	TissueParams
>()('divide-tissue', {
	outputs: [{ name: 'cells', kind: 'growth-cells' }, progressPort],
	start: () => [],
	key: address,
	validateParams: ({ ratio }) => validateTissueRatio(ratio),
	validate: validateGrowthCell,
	order: readRelayVacancy,
	step: (state, cell, _, params, random) => [
		...state,
		...buildDivideTissue(cell, random, params.ratio)
	],
	finish: (cells, progress) => ({ cells, progress })
});

type Sprout = ReturnType<typeof buildSproutSpiral>;
type SpiralParams = FrontierParameters<SproutSite> & Readonly<{ radiusM?: number; riseM?: number }>;
export const sproutSpiralOp = createFrontierOp<
	undefined,
	SproutSite,
	readonly Sprout[],
	WithResult<SproutSite, 'sprouts', Sprout>,
	SpiralParams
>()('sprout-spiral', {
	outputs: [{ name: 'sprouts', kind: 'spiral-sprouts' }, progressPort],
	start: () => [],
	key: ({ address, rank }) => encodeKey([address, String(rank)]),
	randomKey: address,
	validateParams: ({ radiusM, riseM }) => validateSproutDimensions(radiusM, riseM),
	validate: validateSproutSite,
	step: (state, site, _, params, random) => [
		...state,
		buildSproutSpiral(site, random.derive('position'), params.radiusM, params.riseM)
	],
	finish: (sprouts, progress) => ({ sprouts, progress })
});

type LightShoot = NonNullable<ReturnType<typeof buildReachForLight>>;
type LightParams = FrontierParameters<LightSite> & Readonly<{ lengthM?: number }>;
export const reachForLightOp = createFrontierOp<
	Site | undefined,
	LightSite,
	readonly LightShoot[],
	WithResult<LightSite, 'shoots', LightShoot>,
	LightParams
>()('reach-for-light', {
	inputs: [{ ...sitePort, optional: true }],
	outputs: [{ name: 'shoots', kind: 'light-shoots' }, progressPort],
	start: () => [],
	key: address,
	validateParams: ({ lengthM }) => validateReachLength(lengthM),
	validate: validateLightSite,
	order: readRelayVacancy,
	step: (state, site, underground, params) => {
		const shoot = buildReachForLight(site, underground?.obstacles ?? [], params.lengthM);
		return shoot ? [...state, shoot] : state;
	},
	finish: (shoots, progress) => ({ shoots, progress })
});

type Forage = NonNullable<ReturnType<typeof buildForageNetwork>>;
type ForageParams = FrontierParameters<ForageSite> &
	Readonly<{ sinks?: readonly ForageSite[]; clearanceM?: number }>;
export const forageNetworkOp = createFrontierOp<
	Site | undefined,
	ForageSite,
	readonly Forage[],
	WithResult<ForageSite, 'links', Forage>,
	ForageParams
>()('forage-network', {
	inputs: [{ ...sitePort, optional: true }],
	outputs: [{ name: 'links', kind: 'forage-links' }, progressPort],
	start: () => [],
	key: address,
	validateParams: ({ sinks, clearanceM }) => validateForageParams(sinks, clearanceM),
	validate: validateForageSite,
	step: (state, source, site, params) => {
		const link = buildForageNetwork(
			source,
			params.sinks ?? [],
			site?.obstacles ?? [],
			params.clearanceM,
			site?.terrain
		);
		return link ? [...state, link] : state;
	},
	finish: (links, progress) => ({ links, progress })
});

export { digestAndFruitOp } from './digest-op';
