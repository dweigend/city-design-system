import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry } from '../../core/dataflow';
import type { ArchitectureSite } from '../architecture-site';
import { pipelineExample } from './example';
import { architecturePipelineRegistry, occupiedSiteOp, readArchitectureGraph } from './index';

test('identical architecture runs reuse every op and a bearing change only invalidates bearings and gravity', () => {
	const { doc, options } = pipelineExample();
	const ids = ['address-space', 'occupied-site', 'connect', 'bear', 'gravity'] as const;
	const calls = new Map<string, number>();
	const operations = ids.map((id) => {
		const op = architecturePipelineRegistry.get(id);
		if (!op) throw new Error(`Missing operation ${id}`);
		return {
			...op,
			run(input: never, params: never) {
				calls.set(id, (calls.get(id) ?? 0) + 1);
				return op.run(input, params);
			}
		};
	});
	const evaluator = createGraphEvaluator(createOpRegistry(operations));
	const first = readArchitectureGraph(doc, options, evaluator);
	if (!first.ok) throw new Error(first.message);
	const site = first.value.outputs.site as ArchitectureSite;
	expect(site.parcelsByPlanCell.size).toBe(16);
	(site.parcelsByPlanCell as Map<string, readonly string[]>).clear();

	const second = readArchitectureGraph(doc, options, evaluator);
	if (!second.ok) throw new Error(second.message);
	expect((second.value.outputs.site as ArchitectureSite).parcelsByPlanCell.size).toBe(16);
	expect(ids.map((id) => calls.get(id))).toEqual([1, 1, 1, 1, 1]);

	const changed = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'bear' ? { ...node, params: { system: 'frame' } } : node
		)
	};
	const incremental = readArchitectureGraph(changed, options, evaluator);
	const cold = readArchitectureGraph(changed, options);
	expect(incremental).toMatchObject({ ok: true });
	expect(ids.map((id) => calls.get(id))).toEqual([1, 1, 1, 2, 2]);
	if (!incremental.ok || !cold.ok) throw new Error('Expected bearing results');
	expect(incremental.value.outputs.gravity).toEqual(cold.value.outputs.gravity);
});

test('the occupied site operation is frozen and retains its literal registry ID', () => {
	const id: 'occupied-site' = occupiedSiteOp.id;
	expect(Object.isFrozen(occupiedSiteOp)).toBe(true);
	expect(architecturePipelineRegistry.get(id)).toBe(occupiedSiteOp);
});
