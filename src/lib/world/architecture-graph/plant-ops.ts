import type { Op } from '../../core/dataflow';
import { Random } from '../../core/random';
import type { SubsurfaceObstacle } from '../../domain/subsurface';
import type { buildSubsurfaceSite } from '../subsurface-site';
import {
	advanceWorldColonization,
	buildWorldColonization,
	buildWorldVegetation,
	validateVegetationSpec,
	type ColonizationFace,
	type ColonizationWork,
	type VegetationSpec
} from '../organic-growth';
import { createFrontierOp } from './frontier-op';

type SiteResult = ReturnType<typeof buildSubsurfaceSite>;
type PlantInput = Readonly<{ site: SiteResult; obstacles?: readonly SubsurfaceObstacle[] }>;
type Plants = readonly ReturnType<typeof buildWorldVegetation>[];
function readPlantOutput(plants: Plants) {
	return {
		plants,
		parts: plants.flatMap(({ parts }) => parts),
		roots: plants.flatMap(({ roots }) => roots)
	};
}

export const branchingVegetationOp = createFrontierOp<
	PlantInput,
	VegetationSpec,
	Plants,
	ReturnType<typeof readPlantOutput>
>()('branching-vegetation', {
	inputs: [
		{ name: 'site', kind: 'subsurface-site' },
		{ name: 'obstacles', kind: 'subsurface-obstacles', optional: true }
	],
	outputs: [
		{ name: 'plants', kind: 'vegetation' },
		{ name: 'parts', kind: 'parts' },
		{ name: 'roots', kind: 'subsurface-lines' }
	],
	start: () => [],
	key: (plant) => plant?.id,
	validate: validateVegetationSpec,
	randomKey: () => 'plants',
	step: (plants, plant, { site, obstacles = [] }, _, random) => [
		...plants,
		buildWorldVegetation(plant, site.terrain, [...site.obstacles, ...obstacles], random)
	],
	finish: readPlantOutput,
	checkpoint: {
		save: ({ plants }) => plants,
		restore: (snapshot) => readPlantOutput(snapshot as Plants)
	}
});

type ColonyParams = Readonly<{
	version: 'organic-growth/1';
	budget: number;
	frontier: readonly ColonizationFace[];
	spacingM?: number;
}>;
type ColonyInput = readonly ColonizationFace[] | undefined;
type Colonies = ReturnType<typeof buildWorldColonization>;

function readFaces(input: ColonyInput, params: ColonyParams) {
	if (params?.version !== 'organic-growth/1' || !Array.isArray(params.frontier))
		throw new RangeError('Invalid colonization frontier');
	return input ?? params.frontier;
}

export const surfaceColonizationOp = {
	id: 'surface-colonization' as const,
	version: '1',
	ports: { inputs: ['faces'], outputs: ['colonies'] },
	portSpecs: {
		inputs: [{ name: 'faces', kind: 'colonization-faces', optional: true }],
		outputs: [{ name: 'colonies', kind: 'surface-colonies' }]
	},
	run: (input, params) => ({
		ok: true,
		value: buildWorldColonization(
			readFaces(input, params),
			params.budget,
			Random.create(),
			params.spacingM
		)
	}),
	advance(input, params, saved, budget, context) {
		const used = (saved?.stepsUsed ?? 0) + (saved?.active?.walk.stepsUsed ?? 0);
		const slice = Math.min(budget.sliceSteps, budget.stepLimit - used);
		const result = advanceWorldColonization(
			readFaces(input, params),
			params.budget,
			context.deriveRandom('faces'),
			slice,
			params.spacingM,
			saved
		);
		if (result.output)
			return { status: 'complete', output: result.output, stepsUsed: result.stepsUsed };
		return {
			status: used + result.stepsUsed === budget.stepLimit ? 'budget-exhausted' : 'paused',
			continuation: result.continuation,
			stepsUsed: result.stepsUsed
		};
	},
	checkpoint: {
		save: (output) => output.patches,
		restore(snapshot) {
			const patches = snapshot as Colonies['patches'];
			return { patches, stepsUsed: patches.reduce((sum, patch) => sum + patch.stepsUsed, 0) };
		}
	}
} satisfies Op<ColonyInput, Colonies, ColonyParams, string, ColonizationWork>;
