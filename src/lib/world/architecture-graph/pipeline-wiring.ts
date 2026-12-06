import { constraintSolveOp } from './constraint-solve';
import type { ConstraintSolveParameters } from './constraint-input';
import type { ExternalStairParameters } from './external-stair';

/** The bearing site, layout and load case the external stair joins. */
export function readStairEdges() {
	const into = (port: string, from: Readonly<{ node: string; port: string }>) => ({
		id: `stair-${port}`,
		from,
		to: { node: 'external-stair', port }
	});
	return [
		into('site', { node: 'occupied-site', port: 'structureSite' }),
		into('layout', { node: 'bear', port: 'layout' }),
		into('graph', { node: 'bear', port: 'graph' }),
		into('loads', { node: 'bear', port: 'loads' }),
		into('transfers', { node: 'bear', port: 'transfers' })
	];
}

export function readStairNodes(stair?: ExternalStairParameters) {
	return stair ? [{ id: 'external-stair', op: 'external-stair', params: stair }] : [];
}
export function readConstraintOutputs(params?: ConstraintSolveParameters) {
	const node = constraintSolveOp.id;
	return (
		params && {
			constraintDelta: { node, port: 'delta' },
			constraintResolution: { node, port: 'resolution' }
		}
	);
}
