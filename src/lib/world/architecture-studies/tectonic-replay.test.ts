import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { createArchitectureGraphEvaluator } from '../architecture-graph';
import {
	buildTestHouse,
	createArchitectureStudyEvaluator,
	readLayeredNeighborhood,
	testHouseIds,
	testHouseSheets
} from './index';
import { readTectonicBindings } from './tectonic-bindings';
import { createTectonicSite } from './tectonic-site';

test('replays the exact th-10 graph document at a different seed', () => {
	const first = buildTestHouse(1, { id: 'th-10' });
	const second = buildTestHouse(2, { id: 'th-10' });
	const evaluator = createArchitectureStudyEvaluator();
	const replay = evaluator.evaluateGraph(first.doc, { seed: 2 });
	const original = evaluator.evaluateGraph(first.doc, { seed: 1 });
	expect(first.doc).toEqual(second.doc);
	expect(replay).toMatchObject({ ok: true, value: { outputs: { geometry: second.geometry } } });
	expect(original).toMatchObject({ ok: true, value: { outputs: { geometry: first.geometry } } });
	expect(second.geometry.faces).not.toEqual(first.geometry.faces);
	expect(second.storeyM).not.toBe(first.storeyM);
});

test('one cached document honors changed plan and occupancy bindings at the same seed', () => {
	const { pipelineDoc: doc } = buildTestHouse(1, { id: 'th-10' });
	const carrier = createTectonicSite(1, 3, 3);
	const cell = carrier.cell([0, 0], 0);
	const occupancy = new Map([[cell, 'infill']]);
	const evaluator = createArchitectureGraphEvaluator();
	const placed = [] as const;
	const run = () => {
		const result = evaluator.evaluateGraph(doc, {
			seed: 1,
			inputs: readTectonicBindings({ plan: carrier.plan, occupancy, placed })
		});
		if (!result.ok) throw new RangeError(result.message);
		return result.value.outputs;
	};
	const filled = run();
	expect(filled.occupancy).toEqual(new Map([[cell, 'infill']]));
	occupancy.delete(cell);
	expect(run().occupancy).toEqual(new Map());
	occupancy.set(cell, 'infill');
	expect(run().geometry).toEqual(filled.geometry);
	const metadata = new Set(['initial plan']);
	const plan = {
		...carrier.plan,
		passport: { version: 'module-passports/1' as const, bodies: { infill: { metadata } } }
	};
	const replay = () =>
		evaluator.evaluateGraph(doc, {
			seed: 1,
			inputs: readTectonicBindings({ plan, occupancy, placed })
		});
	const expectPlan = (result: ReturnType<typeof replay>, label: string) => {
		expect(result).toMatchObject({
			ok: true,
			value: {
				outputs: {
					bodies: expect.arrayContaining([
						expect.objectContaining({ id: 'infill', passport: { metadata: new Set([label]) } })
					])
				}
			}
		});
	};
	expectPlan(replay(), 'initial plan');
	metadata.clear();
	metadata.add('changed plan');
	expectPlan(replay(), 'changed plan');
});

type Face = ReturnType<typeof buildTestHouse>['geometry']['faces'][number];
const outerSignature = (faces: readonly Face[]) =>
	JSON.stringify(
		faces
			.map(({ outerM }) =>
				outerM
					.map((point) => point.map((n) => Math.round(n * 1e6)).join(','))
					.sort()
					.join(';')
			)
			.sort()
	);

test('catalogue shells are pairwise distinct and rule growth is recorded for all houses', () => {
	const specimens = testHouseIds.map((id) => {
		const sheet = testHouseSheets[id];
		expect(sheet.family.length).toBeGreaterThan(0);
		expect(sheet.newRulesAdded).toBe(sheet.newRules.length);
		expect(sheet.newRulesAdded).toBeGreaterThan(0);
		const { geometry } = buildTestHouse(7, { id });
		return [
			id,
			outerSignature(geometry.faces.filter(({ role }) => role === 'exterior' || role === 'shell'))
		] as const;
	});
	const collisions = specimens.flatMap(([id, geometry], i) =>
		specimens
			.slice(i + 1)
			.filter(([, other]) => geometry === other)
			.map(([other]) => [id, other])
	);
	expect(specimens).toHaveLength(27);
	expect((specimens.length * (specimens.length - 1)) / 2).toBe(351);
	expect(collisions).toEqual([]);
	const [first] = buildTestHouse(7, { id: 'th-08' }).geometry.faces;
	const renamed = {
		...first,
		id: { body: 'renamed', face: 'renamed' },
		outerM: first.outerM.toReversed()
	};
	expect(outerSignature([renamed])).toEqual(outerSignature([first]));
}, 30_000);

test('editing a returned neighborhood fixture cannot change subsequent reads', () => {
	const original = readLayeredNeighborhood(7);
	const first = required(original.reference[0], 'reference plinth');
	const different = first === 'air' ? 'plinth' : 'air';
	original.reference[0] = different;
	expect(original.reference[0]).toBe(different);
	const next = readLayeredNeighborhood(7);
	expect(next.reference[0]).toBe(first);
	expect(next.windowCounts).toEqual(original.windowCounts);
	expect(next.resolved).toEqual(original.resolved);
});
