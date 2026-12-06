import { expect, test } from 'bun:test';
import { bodyPlacementOp, bodySpanOp, definePortOp, type BodyState } from '../architecture-graph';
import { bodyPlacementDefaults, type BodyPlacementParameters } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import {
	createArchitectureStudyEvaluator,
	createEditedStudyPlacementDoc,
	readFrameStudy,
	readSinkStudy,
	readSpanStudy
} from './index';

test('seed 1 publishes both span cuts and reserves their sockets from suggestions', () => {
	const study = readSpanStudy(1, { mode: 'deck' });
	const doc = {
		...study.doc,
		nodes: study.doc.nodes.map((node) =>
			node.id === 'connect' ? { ...node, params: { suggestions: true } } : node
		)
	};
	const result = createArchitectureStudyEvaluator().evaluateGraph(doc, {
		seed: 1,
		inputs: study.inputs
	});
	if (!result.ok) throw new Error(result.message);
	const geometry = result.value.outputs.geometry as typeof study.geometry;
	const span = geometry.links.find(({ role }) => role === 'deck');
	if (!span) throw new Error('Expected the deck');
	const bodies = result.value.outputs.bodies as typeof study.bodies;
	const connections = (result.value.nodes.connect as { connections: typeof study.connections })
		.connections;
	const { structureSite } = result.value.nodes['placed-site'] as { structureSite: StructureSite };
	expect(structureSite.bodies).toEqual(bodies);
	for (const source of span.ends) {
		const body = bodies.find(({ id }) => id === source.module);
		if (!body) throw new Error('Expected a span host');
		expect(body.carved).toBe(true);
		const wall = geometry.faces.find(
			({ source: face, holesM }) =>
				face.body === source.module && face.face === source.socket && holesM.length > 0
		);
		if (!wall) throw new Error('Expected the span wall with an opening');
		expect(body.patches).toContainEqual(
			expect.objectContaining({
				id: wall.id.face,
				holes: wall.holesM
			})
		);
		expect(definePortOp.run({ body, socket: wall.id.face })).toMatchObject({
			ok: false,
			code: 'invalid-port'
		});
		expect(definePortOp.run({ body, socket: source.socket })).toMatchObject({
			ok: false,
			code: 'invalid-port'
		});
		expect(geometry.cutPorts).toContainEqual(expect.objectContaining({ source, cut: 'body-span' }));
		expect(connections.flatMap(({ spec }) => spec.ends)).not.toContainEqual(source);
	}
	const state = result.value.nodes['body-span'] as BodyState;
	const { structureSite: site } = result.value.nodes['occupied-site'] as {
		structureSite: StructureSite;
	};
	const params = { version: 'body-model/1', mode: 'deck', ends: span.ends } as const;
	expect(bodySpanOp.run({ state, site }, params)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: 'Duplicate span'
	});
	expect(
		bodyPlacementOp.run(state, {
			...bodyPlacementDefaults,
			body: span.ends[0].module,
			version: 'body-model/1'
		})
	).toMatchObject({ ok: false, code: 'invalid-parameters' });
});

test('recipe-authored seating replays through explicit placement operations', () => {
	const study = readSinkStudy(9, {});
	const run = createArchitectureStudyEvaluator().evaluateGraph(study.doc, {
		seed: 9,
		inputs: study.inputs
	});
	if (!run.ok) throw new Error(run.message);
	let state = run.value.nodes['body-state'] as BodyState;
	const placements = JSON.parse(
		JSON.stringify(study.layout.placements)
	) as BodyPlacementParameters[];
	expect(placements.every(({ seating }) => seating === 'centered')).toBe(true);
	for (const params of placements) {
		const result = bodyPlacementOp.run(state, { ...params, version: 'body-model/1' });
		if (!result.ok) throw new Error(result.message);
		state = result.value;
	}
	expect(state.bodies).toEqual((run.value.nodes['place-study-bodies'] as BodyState).bodies);
});

test('a saved Frame placement edit without seating puts the fitted floor at grade', () => {
	const seed = 3;
	const { doc, inputs, layout } = readFrameStudy(seed, { rule: 'individual' });
	const { body } = layout.placements[0];
	const edited = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'place-study-bodies'
				? { ...node, params: { placements: [{ body, fill: [1, 1, 0.5] }] } }
				: node
		)
	};
	const evaluated = createArchitectureStudyEvaluator().evaluateGraph(edited, { seed, inputs });
	if (!evaluated.ok) throw new Error(evaluated.message);
	const placed = (evaluated.value.outputs.bodies as BodyState['bodies']).find(
		({ id }) => id === body
	);
	expect(
		Math.min(...(placed?.patches ?? []).flatMap(({ inset }) => inset.map((point) => point[2])))
	).toBe(0);
});

test('a horizontal edit preserves explicitly centered seating', () => {
	const { doc, layout } = readFrameStudy(3, { rule: 'individual' });
	const { body } = layout.placements[0];
	const centered = createEditedStudyPlacementDoc(doc, body, { seating: 'centered' });
	const edited = createEditedStudyPlacementDoc(centered, body, { fill: [0.9, 1, 1] });
	expect(edited.nodes.find(({ op }) => op === 'place-study-bodies')?.params).toMatchObject({
		placements: [{ body, seating: 'centered', fill: [0.9, 1, 1] }]
	});
});

test('a blocked span publishes only one rejection for the same endpoints', () => {
	const seed = 1;
	const study = readSpanStudy(seed, { blocked: true });
	const result = createArchitectureStudyEvaluator().evaluateGraph(study.doc, {
		seed,
		inputs: study.inputs
	});
	if (!result.ok || !study.selectedSpan) throw new Error('Expected the blocked span');
	const state = result.value.nodes['body-span'] as BodyState;
	const { structureSite: site } = result.value.nodes['occupied-site'] as {
		structureSite: StructureSite;
	};
	expect(state.spanRejections).toHaveLength(1);
	expect(
		bodySpanOp.run({ state, site }, { ...study.selectedSpan, version: 'body-model/1' })
	).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: 'Duplicate span'
	});
	expect(state.spanRejections).toHaveLength(1);
});
