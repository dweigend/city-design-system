import type {
	BodyModelGeometry,
	BearResult,
	ArchitecturePipelineParameters
} from '../architecture-graph';
import { createArchitecturePipelineDoc, readArchitectureGraph } from '../architecture-graph';
import type { Occupancy, ModuleBody } from '../../domain/module-body';
import type { GravityResult } from '../../domain/structure';
import type { Vec3 } from '../../core/geometry';
import type { TectonicSite } from './tectonic-site';
import { readTectonicBindings } from './tectonic-bindings';

export type TectonicRecipe = Omit<
	ArchitecturePipelineParameters,
	'addressSpace' | 'suggestions' | 'system'
> &
	Readonly<{ occupancy?: Occupancy }>;

export function runTectonic(seed: number, carrier: TectonicSite, recipe: TectonicRecipe) {
	const { occupancy = new Map(), ...operations } = recipe;
	const doc = createArchitecturePipelineDoc({
		...operations,
		addressSpace: carrier.addressSpace,
		suggestions: false,
		system: 'stack'
	});
	const result = readArchitectureGraph(doc, {
		seed,
		inputs: readTectonicBindings({ plan: carrier.plan, occupancy, placed: [] })
	});
	if (!result.ok) throw new RangeError(result.message);
	const output = result.value.outputs as {
		bodies: readonly ModuleBody[];
		geometry: BodyModelGeometry;
		gravity: GravityResult;
		occupancy: Occupancy;
		route?: readonly Vec3[];
		constraintDelta?: unknown;
		constraintResolution?: unknown;
	};
	return {
		...output,
		stair: recipe.stair,
		addressSpace: carrier.addressSpace,
		doc,
		bearing: result.value.nodes.bear as BearResult,
		site: carrier.site,
		storeyM: carrier.addressSpace.sizing.levelHeightM
	};
}

export type TectonicRun = ReturnType<typeof runTectonic>;
