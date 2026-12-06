import { readSubsurfaceStudyModel } from './subsurface-model';
import type { TerrainMode } from '../../domain/subsurface';
import { subsurfaceStudyPlanOp, subsurfaceStudyCellsOp } from './subsurface-structure-example';
import { createIntegratedSubsurfaceDoc } from './subsurface-example';
import { createOpRegistry, type GraphDoc, type GraphOptions } from '../../core/dataflow';
import {
	architectureBaseOps,
	architecturePipelineOps,
	createArchitectureGraphEvaluator
} from '../architecture-graph';
import { bodyStudyOps } from './body-study-ops';
import { tectonicHouseOp } from './tectonic-recipe';
import { readTectonicBindings } from './tectonic-bindings';

export const architectureStudyRegistry = createOpRegistry([
	...architectureBaseOps,
	...bodyStudyOps,
	tectonicHouseOp,
	subsurfaceStudyPlanOp,
	subsurfaceStudyCellsOp,
	...architecturePipelineOps
]);

export function createArchitectureStudyEvaluator() {
	const evaluator = createArchitectureGraphEvaluator(architectureStudyRegistry);
	function withRecipeDefaults(doc: GraphDoc, options: GraphOptions) {
		const recipeIds = new Set(
			doc.nodes.filter(({ op }) => op === tectonicHouseOp.id).map(({ id }) => id)
		);
		const authored = doc.inputs?.filter(({ to }) => recipeIds.has(to.node));
		if (!authored?.length) return options;
		const defaults = readTectonicBindings({ plan: undefined, occupancy: undefined });
		const inputs = Object.fromEntries(authored.map(({ id, to }) => [id, defaults[to.port]]));
		return { ...options, inputs: { ...inputs, ...options.inputs } };
	}
	return Object.freeze({
		evaluateGraph(doc: GraphDoc, options: GraphOptions = {}) {
			return evaluator.evaluateGraph(doc, withRecipeDefaults(doc, options));
		},
		advanceGraph(
			doc: GraphDoc,
			budget: Parameters<typeof evaluator.advanceGraph>[1],
			options: GraphOptions = {},
			saved?: Parameters<typeof evaluator.advanceGraph>[3]
		) {
			return evaluator.advanceGraph(doc, budget, withRecipeDefaults(doc, options), saved);
		}
	});
}

export function readArchitectureStudyGraph(
	doc: GraphDoc,
	options: GraphOptions = {},
	evaluator = createArchitectureStudyEvaluator()
) {
	return evaluator.evaluateGraph(doc, options);
}

/** Registered graph documents that demonstrate composed library operations. */
export const architectureStudyRecipes = Object.freeze({
	'subsurface-organic': createIntegratedSubsurfaceDoc
});

export function readIntegratedSubsurfaceStudy(seed: number, mode?: TerrainMode) {
	const doc = architectureStudyRecipes['subsurface-organic'](mode);
	const result = readArchitectureStudyGraph(doc, { seed });
	return { doc, result, model: result.ok ? readSubsurfaceStudyModel(result.value) : undefined };
}
