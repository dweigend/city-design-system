import { createOpRegistry, type GraphDoc, type GraphOptions } from '../../core/dataflow';
import { required } from '../../core/invariant';
import {
	architectureGraph,
	architecturePipelineRegistry,
	createArchitectureGraphEvaluator
} from '../architecture-graph';
import { bodyStudyOps } from './body-study-ops';

const architectureOperations = architecturePipelineRegistry.ids.map((id) =>
	required(architecturePipelineRegistry.get(id), id)
);

const pipelineStart = architectureGraph.ids.length;
export const architectureStudyRegistry = createOpRegistry([
	...architectureOperations.slice(0, pipelineStart),
	...bodyStudyOps,
	...architectureOperations.slice(pipelineStart)
]);

export function createArchitectureStudyEvaluator() {
	return createArchitectureGraphEvaluator(architectureStudyRegistry);
}

export function readArchitectureStudyGraph(
	doc: GraphDoc,
	options: GraphOptions = {},
	evaluator = createArchitectureStudyEvaluator()
) {
	return evaluator.evaluateGraph(doc, options);
}
