import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readInfrastructurePorts, type ModuleBody } from '../../domain/module-body';
import type { GravityResult, MemberGraph } from '../../domain/structure';
import {
	architectureSlots,
	createArchitectureGraphEvaluator,
	buildPolarFrames,
	readArchitectureGraph,
	type BodyModelGeometry
} from './index';
import { physicalGraphExample, physicalNodes, physicalPlan } from './physical-example';

test('free and folded bodies use no occupied cells and reach ground through stock, ties and moment paths', () => {
	const { evaluation } = physicalGraphExample();
	if (!evaluation.ok) throw new RangeError(evaluation.message);
	const { bodies, geometry, gravity, graph, occupancy } = evaluation.value.outputs as {
		bodies: readonly ModuleBody[];
		geometry: BodyModelGeometry;
		gravity: GravityResult;
		graph: MemberGraph;
		occupancy: Map<string, string>;
	};
	expect(occupancy.size).toBe(0);
	expect(bodies).toHaveLength(5);
	expect(bodies.every(({ cells }) => cells.length === 0)).toBe(true);
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.balanced).toBe(true);
	expect(gravity.rejectedTransfers ?? []).toEqual([]);
	expect(geometry.slots.every((slot) => architectureSlots.includes(slot))).toBe(true);
	expect(geometry.openings.filter(({ kind }) => kind === 'passage')).toHaveLength(2);
	expect(geometry.physicalBearings?.map(({ mode }) => mode)).toEqual(['moment', 'tie']);
	const arm = required(geometry.physicalBearings?.[0], 'cantilever');
	expect(arm.ratio).toBeCloseTo(4 / 3);
	expect(graph.members.find(({ id }) => id === geometry.physicalBearings?.[1].id)?.role).toBe(
		'tie'
	);
	expect(geometry.polarFrames?.map(({ frame }) => frame)).toEqual(['west', 'east']);
});

test('rejects a free body without a load path and a cantilever exceeding its configured ratio', () => {
	const without = physicalGraphExample(physicalNodes.filter(({ id }) => id !== 'hang')).evaluation;
	expect(without).toMatchObject({ ok: false, code: 'invalid-bearing-layout', nodeId: 'bear' });
	const nodes = physicalNodes.map((node) =>
		node.id === 'project' ? { ...node, params: { ...node.params, maxRatio: 1 } } : node
	);
	expect(physicalGraphExample(nodes).evaluation).toMatchObject({ ok: false, nodeId: 'project' });
});

test('free bodies still require shared parcel rights where their geometry crosses parcels', () => {
	const [core] = physicalNodes;
	const { doc, options } = physicalGraphExample([core]);
	const plan = {
		...physicalPlan,
		parcelsByPlanCell: new Map(
			physicalPlan.grid.cells.map(({ id }, index) => [id, [String(index)]])
		)
	};
	const crossed = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.id === core.id ? { ...core, params: { ...core.params, originM: [-6, -8, 0] } } : node
		)
	};
	const result = readArchitectureGraph(crossed, {
		...options,
		inputs: {
			...options.inputs,
			plan: { value: plan, revision: 'no-shared-rights' }
		}
	});
	expect(result).toMatchObject({ ok: false, nodeId: 'placed-site' });
});

test('polar frames use explicit angle locks, rise and centred twist', () => {
	const frames = buildPolarFrames({
		parent: 'world',
		radiusM: 2,
		startRad: 0,
		stepRad: Math.PI,
		twistRad: 0.4,
		members: [
			{ frame: 'a', pivotM: [0, 0, 0] },
			{ frame: 'b', pivotM: [0, 0, 0], angleRad: 0, riseM: 3 }
		]
	});
	expect(frames.map(({ offsetM }) => offsetM)).toEqual([
		[2, 0, 0],
		[2, 0, 3]
	]);
	expect(frames.map(({ yawRad }) => yawRad)).toEqual([-0.2, 0.2]);
});

test('a free body resolves its typed roof service from the site passport on cold and warm runs', () => {
	const [core] = physicalNodes;
	const { doc, options } = physicalGraphExample([core]);
	const plan = {
		...physicalPlan,
		passport: {
			version: 'module-passports/1',
			bodies: {
				core: {
					infrastructure: {
						ports: [{ id: 'supply', socket: 'top', service: 'water', direction: 'in' }],
						storage: [{ id: 'roof', kind: 'basin', capacity: 4, unit: 'm³', ports: ['supply'] }]
					}
				}
			}
		}
	} as const;
	const bound = {
		...options,
		inputs: { ...options.inputs, plan: { value: plan, revision: 'service' } }
	};
	const evaluator = createArchitectureGraphEvaluator();
	for (let runNumber = 0; runNumber < 2; runNumber++) {
		const run = readArchitectureGraph(doc, bound, evaluator);
		if (!run.ok) throw new RangeError(run.message);
		const [body] = run.value.outputs.bodies as readonly ModuleBody[];
		expect(
			readInfrastructurePorts(body).map(({ service, aperture }) => [
				service.id,
				aperture.socket,
				aperture.owner
			])
		).toEqual([['supply', 'top', 'core']]);
		expect(body.passport?.infrastructure?.storage?.[0].capacity).toBe(4);
	}
});
