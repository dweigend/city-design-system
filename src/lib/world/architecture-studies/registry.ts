import { createOpRegistry, type GraphDoc, type GraphOptions } from '../../core/dataflow';
import {
	architectureBaseOps,
	architecturePipelineOps,
	createArchitectureGraphEvaluator
} from '../architecture-graph';
import { bodyStudyOps } from './body-study-ops';

export const architectureStudyRegistry = createOpRegistry([
	...architectureBaseOps,
	...bodyStudyOps,
	...architecturePipelineOps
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
