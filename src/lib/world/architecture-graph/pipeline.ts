import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphDoc,
	type GraphNode,
	type GraphOptions
} from '../../core/dataflow';
import { architectureBaseOps } from './operations';
import { growAlongAxisOp } from './grow-along-axis';
import { heightBandsOp } from './height-bands';
import { coreDockOp } from './core-dock';
import { externalStairOp } from './external-stair';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';
import { readBodyWriterConflict, type BodyOperation } from './body-access';
import { bodySupportOp } from './body-support';
import { bodySpanOp } from './body-span';
import { bodyInsertOp } from './body-insert';
import { bodyShellOp } from './body-shell';
import { occupiedSiteOp } from './occupied-site';
import { bodyFreeOp, bodyRibbonOp } from './physical-body-ops';
import { polarFrameOp } from './polar-frame';
import { bodyHollowOp } from './body-hollow';
import { bodyCantileverOp, bodySuspendOp } from './body-hanger';
import { constraintSolveOp } from './constraint-solve';
import { subsurfaceSiteOp } from './subsurface-ops';
import { volumePassportOp } from './volume-ops';
import { branchingVegetationOp, surfaceColonizationOp } from './plant-ops';
import {
	rootDownOp,
	divideTissueOp,
	sproutSpiralOp,
	reachForLightOp,
	forageNetworkOp,
	digestAndFruitOp
} from './organic-ops';

export const architecturePipelineOps = [
	growAlongAxisOp,
	occupiedSiteOp,
	externalStairOp,
	heightBandsOp,
	coreDockOp,
	bodyStateOp,
	bodyFrameOp,
	bodyPlacementOp,
	bodyShellOp,
	bodyInsertOp,
	bodySpanOp,
	bodySupportOp,
	placedSiteOp,
	bodyFreeOp,
	bodyHollowOp,
	bodyRibbonOp,
	polarFrameOp,
	bodyCantileverOp,
	bodySuspendOp,
	constraintSolveOp,
	subsurfaceSiteOp,
	volumePassportOp,
	rootDownOp,
	divideTissueOp,
	sproutSpiralOp,
	reachForLightOp,
	forageNetworkOp,
	digestAndFruitOp,
	branchingVegetationOp,
	surfaceColonizationOp
] as const;

/** Registry for the architecture pipeline, including its occupancy adapter. */
export const architecturePipelineRegistry = createOpRegistry([
	...architectureBaseOps,
	...architecturePipelineOps
]);

type ArchitectureRegistry = Omit<Parameters<typeof createGraphEvaluator>[0], 'get'> & {
	get(op: string):
		| (ReturnType<Parameters<typeof createGraphEvaluator>[0]['get']> & {
				bodyAccess?: BodyOperation<never, unknown, never>['bodyAccess'];
		  })
		| undefined;
};

/** Creates an architecture evaluator with a caller-owned cache and checkpoint driver. */
export function createArchitectureGraphEvaluator(
	registry: ArchitectureRegistry = architecturePipelineRegistry
) {
	const driver = createGraphEvaluator(registry);
	const readBodyAccess = ({ op, params }: GraphNode) => registry.get(op)?.bodyAccess?.(params);
	return Object.freeze({
		evaluateGraph(doc: GraphDoc, options: GraphOptions = {}) {
			const conflict = readBodyWriterConflict(doc, readBodyAccess);
			return conflict ? { ok: false as const, ...conflict } : driver.evaluateGraph(doc, options);
		},
		advanceGraph(...args: Parameters<typeof driver.advanceGraph>) {
			const conflict = readBodyWriterConflict(args[0], readBodyAccess);
			return conflict ? { status: 'error' as const, ...conflict } : driver.advanceGraph(...args);
		}
	});
}

/** Evaluates an architecture graph with the shared core driver and the registered operations. */
export function readArchitectureGraph(
	doc: GraphDoc,
	options: GraphOptions = {},
	evaluator = createArchitectureGraphEvaluator()
) {
	return evaluator.evaluateGraph(doc, options);
}
