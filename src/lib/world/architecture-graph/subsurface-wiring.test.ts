import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import { createArchitectureGraphEvaluator } from './index';

test('digest-and-fruit preserves site passports when wired only from subsurface-site', () => {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'site',
				op: 'subsurface-site',
				params: {
					version: 'subsurface/1',
					address: 'yard',
					terrain: { mode: 'flat', datumZ: 0, origin: [0, 0] },
					utilities: [
						{
							address: 'site-water',
							kind: 'pipe',
							service: 'water',
							radiusM: 0.2,
							start: [0, 0, -2],
							end: [8, 0, -2]
						}
					]
				}
			},
			{
				id: 'digest',
				op: 'digest-and-fruit',
				params: { version: 'organic-growth/1', budget: 0, frontier: [] }
			}
		],
		edges: [
			{
				id: 'site-edge',
				from: { node: 'site', port: 'site' },
				to: { node: 'digest', port: 'site' }
			}
		],
		outputs: {
			site: { node: 'digest', port: 'site' },
			passports: { node: 'digest', port: 'passports' }
		}
	};
	const evaluated = createArchitectureGraphEvaluator().evaluateGraph(doc, { seed: 35 });
	expect(evaluated.ok).toBe(true);
	if (!evaluated.ok) return;
	const site = evaluated.value.outputs.site as { passports: { volumes: Record<string, unknown> } };
	expect(Object.keys(site.passports.volumes)).toContain('site-water');
	expect(evaluated.value.outputs.passports).toEqual(site.passports);
});

test('root-down rejects duplicate feeder addresses beyond its frontier budget', () => {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'site',
				op: 'subsurface-site',
				params: {
					version: 'subsurface/1',
					address: 'yard',
					terrain: { mode: 'flat', datumZ: 0, origin: [0, 0] }
				}
			},
			{
				id: 'root',
				op: 'root-down',
				params: {
					version: 'organic-growth/1',
					budget: 1,
					frontier: [
						{ address: 'first', position: [0, 0, 4], loadKn: 20 },
						{
							address: 'second',
							position: [4, 0, 4],
							loadKn: 20,
							feeders: [
								{ address: 'dup', position: [4, 1, 6], loadKn: 5 },
								{ address: 'dup', position: [4, -1, 6], loadKn: 5 }
							]
						}
					]
				}
			}
		],
		edges: [
			{ id: 'site-edge', from: { node: 'site', port: 'site' }, to: { node: 'root', port: 'site' } }
		],
		outputs: { cores: { node: 'root', port: 'cores' } }
	};
	expect(createArchitectureGraphEvaluator().evaluateGraph(doc, { seed: 35 })).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'root',
		message: expect.stringMatching(/Duplicate root feeder address/)
	});
});
