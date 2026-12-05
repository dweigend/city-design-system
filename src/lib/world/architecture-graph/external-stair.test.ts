import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import type { PlaceableObject } from '../../core/object';
import type { GravityResult, MemberGraph } from '../../domain/structure';
import { externalStairExample } from './example';
import { architecturePipelineRegistry, externalStairOp, type ExternalStairInput } from './index';

type Outputs = Readonly<{
	route: readonly Vec3[];
	stair: PlaceableObject;
	gravity: GravityResult;
	graph: MemberGraph;
	loadGraph: MemberGraph;
}>;

function evaluate(figure: 'straight' | 'corner') {
	const { evaluation, stair, doc, options } = externalStairExample(figure);
	if (!evaluation.ok) throw new Error(evaluation.message);
	return { outputs: evaluation.value.outputs as unknown as Outputs, stair, doc, options };
}

test('the pipeline registry carries the external stair between bearing and gravity', () => {
	expect(architecturePipelineRegistry.get('external-stair')).toBe(externalStairOp);
	const { doc } = evaluate('straight');
	const into = doc.edges.filter(({ to }) => to.node === 'gravity').map(({ from }) => from.node);
	expect(new Set(into)).toEqual(new Set(['external-stair']));
});

test('a straight run climbs from the ground to an upper landing level with its port', () => {
	const { outputs } = evaluate('straight');
	const heights = outputs.route.map(([, , z]) => z);
	expect(heights[0]).toBe(0);
	expect(Math.max(...heights)).toBeCloseTo(3, 9);
	expect(heights.at(-1)).toBeCloseTo(3, 9);
	// The upper landing spans its configured length in front of the port.
	const top = outputs.route.filter(([, , z]) => Math.abs(z - 3) < 1e-9);
	expect(Math.abs(top[0][0] - (top.at(-1) as Vec3)[0])).toBeCloseTo(2.4, 9);
	expect(outputs.stair.parts.map(({ slot }) => slot).sort()).toEqual([
		'stair-plinth',
		'stair-rail',
		'stairs'
	]);
});

test('every stair load reaches the ground through the plinth or the host facade', () => {
	for (const figure of ['straight', 'corner'] as const) {
		const { outputs } = evaluate(figure);
		expect(outputs.gravity.status).toBe('routed');
		expect(outputs.gravity.unsupported).toEqual([]);
		expect(outputs.gravity.balanced).toBe(true);
		expect(outputs.loadGraph.members.length).toBeGreaterThan(outputs.graph.members.length);
	}
});

test('a zigzag turns the corner on a level landing at the lower stop', () => {
	const { outputs } = evaluate('corner');
	const corner = outputs.route.find(([x, y]) => x > 10 && y < -2.5);
	expect(corner).toBeDefined();
	expect((corner as Vec3)[2]).toBe(0);
	const slots = outputs.stair.parts.map(({ slot }) => slot);
	expect(slots).toEqual(['stairs']);
});

test('the same graph and inputs give the same stair', () => {
	const a = evaluate('corner').outputs.route;
	const b = evaluate('corner').outputs.route;
	expect(b).toEqual(a);
});

test('a flight too steep for its facade and an unknown port are rejected by code', () => {
	const { evaluation, stair } = externalStairExample('straight');
	if (!evaluation.ok) throw new Error(evaluation.message);
	const { nodes } = evaluation.value;
	const bear = nodes.bear as ExternalStairInput & { layout: ExternalStairInput['layout'] };
	const site = (nodes['occupied-site'] as { structureSite: ExternalStairInput['site'] })
		.structureSite;
	const input: ExternalStairInput = { ...bear, site };
	const upper = stair.stops[1];
	const steep = externalStairOp.run(input, {
		...stair,
		stops: [upper, { ...upper, at: 'top' }]
	});
	expect(steep.ok ? 'ok' : steep.code).toBe('too-steep');
	const unknown = externalStairOp.run(input, {
		...stair,
		stops: [stair.stops[0], { module: 'row', socket: 'missing' }]
	});
	expect(unknown.ok ? 'ok' : unknown.code).toBe('invalid-stop');
	expect(externalStairOp.run(input, stair).ok).toBe(true);
});
