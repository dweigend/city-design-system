import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import type { PlaceableObject } from '../../core/object';
import type { GravityResult, MemberGraph } from '../../domain/structure';
import { readVertexMean } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readBayCells } from '../../domain/address-space';
import { readPortIndex, readPortKey } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import { externalStairExample } from './example';
import {
	architecturePipelineRegistry,
	createOccupiedSite,
	externalStairOp,
	type ExternalStairInput
} from './index';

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

function stairInput(figure: 'straight' | 'corner' = 'straight') {
	const { evaluation, stair } = externalStairExample(figure);
	if (!evaluation.ok) throw new Error(evaluation.message);
	const { nodes, outputs } = evaluation.value;
	const bear = nodes.bear as Omit<ExternalStairInput, 'site'>;
	const site = (nodes['occupied-site'] as { structureSite: ExternalStairInput['site'] })
		.structureSite;
	return { input: { ...bear, site }, stair, addressed: outputs.site as ArchitectureSite };
}

test('straight mode rejects a corner turn', () => {
	const { input, stair } = stairInput('corner');
	expect(externalStairOp.run(input, { ...stair, figure: 'straight' })).toMatchObject({
		ok: false,
		code: 'unreachable-stop',
		message: expect.stringContaining('share one facade plane')
	});
});

test('duplicate stops and vertically aligned stops need horizontal run length', () => {
	const { input, stair } = stairInput();
	const upper = stair.stops[1];
	for (const other of [upper, { ...upper, at: 'top' } as const])
		expect(externalStairOp.run(input, { ...stair, stops: [upper, other] })).toMatchObject({
			ok: false,
			code: 'invalid-stop'
		});
});

test('a flight too steep for its facade and an unknown port are rejected by code', () => {
	const { input, stair, addressed } = stairInput();
	const lower = stair.stops[0];
	const nextCell = readCell(addressed, -2.5, -2.5, 1);
	const next = required(
		input.site.bodies
			.flatMap(({ ports }) => ports)
			.find(({ role, frame }) => role.cell === nextCell.id && frame.normal[1] < -0.99),
		'upper port in the next bay'
	);
	const steep = externalStairOp.run(input, {
		...stair,
		stops: [lower, { module: next.owner, socket: next.socket }]
	});
	expect(steep.ok ? 'ok' : steep.code).toBe('too-steep');
	const unknown = externalStairOp.run(input, {
		...stair,
		stops: [lower, { module: 'row', socket: 'missing' }]
	});
	expect(unknown.ok ? 'ok' : unknown.code).toBe('invalid-stop');
	expect(externalStairOp.run(input, stair).ok).toBe(true);
});

function readCell(site: ArchitectureSite, x: number, y: number, level: number) {
	const column = required(
		site.columns.find(({ corners }) => {
			const [cx, cy] = readVertexMean(corners.map(({ position }) => position));
			return Math.abs(cx - x) < 1e-6 && Math.abs(cy - y) < 1e-6;
		}),
		'column at the fixture coordinates'
	);
	return required(
		readBayCells(site.space, `${column.planCellId}/level/${level}`)[0],
		'cell in the fixture bay'
	);
}

test('an occupied cell across a stop face blocks its landing', () => {
	const { input, stair, addressed } = stairInput();
	const occupancy = new Map(input.site.occupancy);
	const { role } = required(
		readPortIndex(input.site.bodies).get(readPortKey(stair.stops[1])),
		'upper port'
	);
	occupancy.set(required(role.across, 'cell across the upper port'), 'neighbour');
	const { structureSite: site } = createOccupiedSite({ site: addressed, occupancy });
	expect(externalStairOp.run({ ...input, site }, stair)).toMatchObject({
		ok: false,
		code: 'unreachable-stop',
		message: expect.stringContaining('face')
	});
});

test('an occupied cell beside the run blocks it even with both stop faces clear', () => {
	const { input, stair, addressed } = stairInput();
	const occupancy = new Map(input.site.occupancy);
	const obstacle = readCell(addressed, 2.5, -7.5, 0);
	occupancy.set(obstacle.id, 'neighbour');
	const { structureSite: site } = createOccupiedSite({ site: addressed, occupancy });
	expect(externalStairOp.run({ ...input, site }, stair)).toMatchObject({
		ok: false,
		code: 'unreachable-stop',
		message: expect.stringContaining(`intersects occupied cell ${obstacle.id}`)
	});
	// An obstacle in the same footprint but above the whole stair is clear.
	occupancy.delete(obstacle.id);
	const overhead = readCell(addressed, 2.5, -7.5, 2);
	occupancy.set(overhead.id, 'neighbour');
	expect(
		externalStairOp.run(
			{
				...input,
				site: createOccupiedSite({ site: addressed, occupancy }).structureSite
			},
			stair
		).ok
	).toBe(true);
});

test('an elevated bracket requires a verified joint on its host cell', () => {
	const { input, stair } = stairInput('corner');
	const { role } = required(
		readPortIndex(input.site.bodies).get(readPortKey(stair.stops[0])),
		'upper port'
	);
	for (const joints of [[], ['missing-joint']]) {
		const cellJoints = new Map(input.layout.cellJoints).set(role.cell ?? '', joints);
		expect(
			externalStairOp.run({ ...input, layout: { ...input.layout, cellJoints } }, stair)
		).toMatchObject({
			ok: false,
			code: 'unreachable-stop',
			message: expect.stringContaining('No bearing joint')
		});
	}
});
