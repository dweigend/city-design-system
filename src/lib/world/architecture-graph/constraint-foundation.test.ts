import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readNeighbors } from '../../domain/address-space';
import { addressSpaceOp, createArchitecturePipelineDoc, readArchitectureGraph } from './index';
import { galleryGrammar } from './constraint-example';
import { addressSpace } from './example';
import { physicalPlan } from './physical-example';

function basementFixture() {
	const address = { ...addressSpace, basement: true };
	const addressed = addressSpaceOp.run(physicalPlan, address);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const { space, lattice } = addressed.value;
	const ground = required(
		space.cells.find(({ level }) => level === 0),
		'ground cell'
	).id;
	const basement = required(
		readNeighbors(space, ground).find((id) => space.cell(id)?.level === lattice.basementLevel),
		'coupled basement cell'
	);
	const occupancy = new Map([
		[ground, 'core'],
		[basement, 'core']
	]);
	const options = {
		inputs: {
			plan: { value: physicalPlan, revision: 'basement-plan' },
			occupancy: { value: occupancy, revision: 'basement-occupancy' },
			placed: { value: [], revision: 'basement-placed' }
		}
	};
	return { address, ground, basement, occupancy, options };
}

test('deleting a ground cell cannot remove its frozen basement cell', () => {
	const { address, ground, basement, occupancy, options } = basementFixture();
	const before = new Map(occupancy);
	const doc = createArchitecturePipelineDoc({
		addressSpace: address,
		system: 'stack',
		suggestions: false,
		constraints: {
			mode: 'cells',
			grammar: galleryGrammar,
			graph: { cells: [{ id: ground }, { id: basement, frozenArchetypeId: 'gallery' }], edges: [] },
			effects: [{ archetype: 'gallery', action: 'delete' }]
		}
	});
	expect(readArchitectureGraph(doc, options)).toMatchObject({
		ok: false,
		nodeId: 'constraint-solve',
		message: expect.stringContaining('frozen cell')
	});
	expect(occupancy).toEqual(before);
});

test('explicit basement deletion fails atomically while its ground cell is occupied', () => {
	const { address, ground, basement, occupancy, options } = basementFixture();
	const before = new Map(occupancy);
	const doc = createArchitecturePipelineDoc({
		addressSpace: address,
		system: 'stack',
		suggestions: false,
		constraints: {
			mode: 'cells',
			grammar: galleryGrammar,
			graph: { cells: [{ id: basement }], edges: [] },
			effects: [{ archetype: 'gallery', action: 'delete' }]
		}
	});
	expect(readArchitectureGraph(doc, options)).toMatchObject({
		ok: false,
		nodeId: 'constraint-solve',
		message: expect.stringContaining('restore deleted cell')
	});
	expect(occupancy.get(ground)).toBe('core');
	expect(occupancy).toEqual(before);
});

test('a compatible ground delete publishes the coupled basement deletion in its delta', () => {
	const { address, ground, basement, options } = basementFixture();
	const doc = createArchitecturePipelineDoc({
		addressSpace: address,
		system: 'stack',
		suggestions: false,
		constraints: {
			mode: 'cells',
			grammar: galleryGrammar,
			graph: { cells: [{ id: ground }], edges: [] },
			effects: [{ archetype: 'gallery', action: 'delete' }]
		}
	});
	const run = readArchitectureGraph(doc, options);
	if (!run.ok) throw new RangeError(run.message);
	expect(run.value.outputs.occupancy).toEqual(new Map());
	expect(run.value.outputs.constraintDelta).toEqual(
		expect.arrayContaining([ground, basement].map((cell) => ({ cell, from: 'core', to: null })))
	);
});

test('explicit basement occupancy fails atomically when its ground cell is empty', () => {
	const { address, basement, options } = basementFixture();
	const occupancy = new Map<string, string>();
	const doc = createArchitecturePipelineDoc({
		addressSpace: address,
		system: 'stack',
		suggestions: false,
		constraints: {
			mode: 'cells',
			grammar: galleryGrammar,
			graph: { cells: [{ id: basement }], edges: [] },
			effects: [{ archetype: 'gallery', action: 'occupy', owner: 'basement-room' }]
		}
	});
	const result = readArchitectureGraph(doc, {
		inputs: { ...options.inputs, occupancy: { value: occupancy, revision: 'empty' } }
	});
	expect(result).toMatchObject({
		ok: false,
		nodeId: 'constraint-solve',
		message: expect.stringContaining('explicitly occupied cell')
	});
	expect(occupancy.size).toBe(0);
});
