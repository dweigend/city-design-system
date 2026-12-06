import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { bodyPlacementDefaults, type Occupancy } from '../../../lib/domain/module-body';
import { createBodyPlacementDoc } from '../../../lib/world/architecture-graph';
import { createStudyRunner } from '../../../lib/world/architecture-studies';
import { createStudyInputReader } from './study-inputs';
import { pruneStudyPlacements } from './study-placement-pruning';
import { createStudyDoc, readPrimaryNode } from './study-graph';
import { canonical, parameters, plan } from './study-test-fixture';

const manual = { ...parameters, lattice: 'box' } as const;

function setup() {
	const runner = createStudyRunner();
	const readInputs = createStudyInputReader(runner);
	function inputs(settings: typeof manual, doc = createStudyDoc(settings)) {
		const read = readInputs({
			doc,
			canonical: createStudyDoc(settings),
			parameters: settings,
			plan,
			storeyCap: 8
		});
		if (!read.ok) throw new Error(read.message);
		return read.value;
	}
	function evaluate(doc: GraphDoc, settings: typeof manual) {
		const result = runner.readRun(doc, inputs(settings, doc).bindings);
		if (!result.ok) throw new Error(result.message);
		return result.value;
	}
	return { runner, inputs, evaluate };
}

function height(
	occupancy: Occupancy,
	site: ReturnType<ReturnType<typeof setup>['inputs']>['rawSite']
) {
	return Math.max(
		...[...occupancy.keys()].flatMap(
			(id) => site.space.cell(id)?.faces.flatMap(({ loop }) => loop.map(([, , z]) => z)) ?? []
		)
	);
}

test.each([false, true])(
	'Storeys clips and restores occupied height with Grow tower %s',
	(grow) => {
		const { evaluate } = setup();
		const runAt = (storeys: number) => {
			const params = { ...manual, storeys, steps: grow ? storeys : 0 };
			return evaluate(createStudyDoc(params), params);
		};
		const high = runAt(6);
		const low = runAt(1);
		expect(height(low.occupancy, low.site)).toBeLessThan(height(high.occupancy, high.site));
		expect(runAt(6).occupancy).toEqual(high.occupancy);
	}
);

test('the prospective graph uses candidate growth, addressing, edits and placements without committing', () => {
	const { runner, inputs, evaluate } = setup();
	const grown = { ...manual, storeys: 3, steps: 3 };
	const manualDoc = createStudyDoc(manual);
	const initial = inputs(manual, manualDoc);
	const target = createStudyDoc(grown);
	const tower = evaluate(target, grown);
	const body = tower.bodies.find(({ id }) => id.startsWith('growth/'));
	if (!body) throw new Error('Expected a tower owner');
	const edited = { ...grown, steps: 0 };
	const height = createStudyDoc(edited);
	const candidate = inputs(edited, height);
	expect(candidate.mode).toBe('manual');
	expect(candidate.manualSeed).not.toEqual(inputs(grown, target).manualSeed);
	expect(candidate.bindings.occupancy.revision).not.toBe(initial.bindings.occupancy.revision);

	const [cell] = body.cells;
	const placement = createBodyPlacementDoc(target, [{ ...bodyPlacementDefaults, body: body.id }]);
	const read = createStudyInputReader(runner);
	const placed = initial.placed;
	expect(placed.length).toBeGreaterThan(0);
	const session = {
		key: initial.sessionKey,
		grown: { edits: new Map([[cell, body.id]]), placed, counter: 2, selection: {} }
	};
	const prospective = read({
		doc: placement,
		canonical: target,
		parameters: grown,
		plan,
		storeyCap: 8,
		sessions: session
	});
	if (!prospective.ok) throw new Error(prospective.message);
	expect(prospective.value.bindings.placed.value).toBe(placed);
	expect(prospective.value.bindings.edits.value).toBe(session.grown.edits);
	expect(prospective.value.bindings.edits.revision).not.toBe(initial.bindings.edits.revision);
	expect(runner.readRun(placement, prospective.value.bindings).ok).toBe(true);
	expect(inputs(manual, manualDoc).bindings.occupancy.revision).toBe(
		initial.bindings.occupancy.revision
	);
});

test.each([
	['the manual preset', manual],
	['a one-storey tower', { ...manual, storeys: 1, steps: 1 }]
] as const)(
	'pruning stale placement and frame for %s keeps validation strict',
	(_label, settings) => {
		const { runner, inputs, evaluate } = setup();
		const grown = { ...manual, storeys: 6, steps: 6 };
		const target = createStudyDoc(grown);
		const before = evaluate(target, grown);
		const after = evaluate(createStudyDoc(settings), settings);
		const living = new Set(after.occupancy.values());
		const removed = before.bodies.find(({ id }) => !living.has(id));
		if (!removed) throw new Error('Expected an owner to disappear on switching modes');
		const frame = {
			frame: 'edited-tower',
			parent: 'world',
			offsetM: [0, 0, 0],
			pivotM: [0, 0, 0],
			yawRad: 0
		} as const;
		const placements = [{ ...bodyPlacementDefaults, body: removed.id, frame: frame.frame }];
		const authored = createBodyPlacementDoc(target, placements, [frame]);
		const candidate = createBodyPlacementDoc(createStudyDoc(settings), placements, [frame]);
		const bindings = inputs(settings, candidate).bindings;
		expect(runner.readRun(candidate, bindings)).toMatchObject({
			ok: false,
			code: 'invalid-parameters',
			message: expect.stringContaining('Unknown occupied body')
		});
		const fixed = pruneStudyPlacements(candidate, authored, before.occupancy, after.occupancy);
		expect(fixed.nodes.some(({ op }) => op === 'body-placement' || op === 'body-frame')).toBe(
			false
		);
		expect(runner.readRun(fixed, bindings).ok).toBe(true);
		expect(pruneStudyPlacements(candidate, canonical, before.occupancy, after.occupancy)).toBe(
			candidate
		);
	}
);

test('an unwired growth operation cannot control the active model', () => {
	const doc = createStudyDoc(manual);
	const detached = {
		...doc,
		edges: doc.edges.filter(({ from }) => from.node !== 'grow-along-axis')
	};
	expect(readPrimaryNode(detached, 'steps')).toBeUndefined();
});

test('route projection and its callers do not run the bearing or gravity operation', () => {
	const dir = import.meta.dir;
	const files = readdirSync(dir, { recursive: true, encoding: 'utf8' });
	const offending = files.filter((file) => {
		if (!/\.(?:ts|svelte)$/.test(file)) return false;
		const source = readFileSync(join(dir, file), 'utf8');
		return /\b(?:bear|bearOp|routeGravity|gravityOp)\s*\.\s*run\s*\(/.test(source);
	});
	expect(offending).toEqual([]);
});
