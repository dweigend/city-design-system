import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import { addressSpace, plan } from './example';
import { addressSpaceOp, createArchitectureGraphEvaluator } from './index';

const owner = { ownerId: 'owner', ensembleId: 'site' };

test('imported faces cannot fabricate adjacency between two occupied volumes', () => {
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const cells = addressed.value.space.cells.filter(({ level }) => level === 0);
	const [a] = cells;
	const b = cells.find((cell) => cell !== a && a.faces.every(({ across }) => across !== cell.id));
	if (!b) throw new Error('Expected nonadjacent cells');
	const use = { use: 'vacant', owner, material: 'stone' };
	const imported = JSON.parse(
		JSON.stringify({
			format: 'dataflow/1',
			nodes: [
				{ id: 'space', op: 'address-space', params: addressSpace },
				{ id: 'occupied', op: 'occupied-site' },
				{
					id: 'passport',
					op: 'volume-passport',
					params: {
						version: 'volume-passports/1',
						occupied: { siteAddress: 'yard', uses: { left: use, right: use } },
						faces: [{ a: a.id, b: b.id, orientation: 'horizontal' }],
						merges: [
							{
								sources: ['left', 'right'],
								target: { address: 'join', owner, siteAddress: 'yard' }
							}
						]
					}
				}
			],
			inputs: [
				{ id: 'plan', to: { node: 'space', port: 'plan' } },
				{ id: 'occupancy', to: { node: 'occupied', port: 'occupancy' } }
			],
			edges: [
				{
					id: 'site',
					from: { node: 'space', port: 'site' },
					to: { node: 'occupied', port: 'site' }
				},
				{
					id: 'structure',
					from: { node: 'occupied', port: 'structureSite' },
					to: { node: 'passport', port: 'structure' }
				}
			],
			outputs: { passports: { node: 'passport', port: 'passports' } }
		})
	) as GraphDoc;
	const result = createArchitectureGraphEvaluator().evaluateGraph(imported, {
		inputs: {
			plan: { revision: 'plan', value: plan },
			occupancy: {
				revision: 'separated',
				value: new Map([
					[a.id, 'left'],
					[b.id, 'right']
				])
			}
		}
	});
	expect(result).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'passport',
		message: expect.stringMatching(/share an addressed face/)
	});
});

test('a second volume-passport node wired only by passports rejects fabricated cell adjacency', () => {
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const cells = addressed.value.space.cells.filter(({ level }) => level === 0);
	const [a] = cells;
	const b = cells.find((cell) => cell !== a && a.faces.every(({ across }) => across !== cell.id));
	if (!b) throw new Error('Expected nonadjacent cells');
	const use = { use: 'vacant', owner, material: 'stone' };
	const imported = JSON.parse(
		JSON.stringify({
			format: 'dataflow/1',
			nodes: [
				{ id: 'space', op: 'address-space', params: addressSpace },
				{ id: 'occupied', op: 'occupied-site' },
				{
					id: 'first',
					op: 'volume-passport',
					params: {
						version: 'volume-passports/1',
						occupied: { siteAddress: 'yard', uses: { left: use, right: use } }
					}
				},
				{
					id: 'second',
					op: 'volume-passport',
					params: {
						version: 'volume-passports/1',
						faces: [{ a: a.id, b: b.id, orientation: 'horizontal' }],
						merges: [
							{
								sources: ['left', 'right'],
								target: { address: 'join', owner, siteAddress: 'yard' }
							}
						]
					}
				}
			],
			inputs: [
				{ id: 'plan', to: { node: 'space', port: 'plan' } },
				{ id: 'occupancy', to: { node: 'occupied', port: 'occupancy' } }
			],
			edges: [
				{
					id: 'site',
					from: { node: 'space', port: 'site' },
					to: { node: 'occupied', port: 'site' }
				},
				{
					id: 'structure',
					from: { node: 'occupied', port: 'structureSite' },
					to: { node: 'first', port: 'structure' }
				},
				{
					id: 'passports',
					from: { node: 'first', port: 'passports' },
					to: { node: 'second', port: 'passports' }
				}
			],
			outputs: { passports: { node: 'second', port: 'passports' } }
		})
	) as GraphDoc;
	const result = createArchitectureGraphEvaluator().evaluateGraph(imported, {
		inputs: {
			plan: { revision: 'plan', value: plan },
			occupancy: {
				revision: 'separated',
				value: new Map([
					[a.id, 'left'],
					[b.id, 'right']
				])
			}
		}
	});
	expect(result).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'second',
		message: expect.stringMatching(/share an addressed face/)
	});
});
