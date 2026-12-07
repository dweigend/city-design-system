import { required } from '../../core/invariant';
import { readNeighbors } from '../../domain/address-space';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	type ConstraintSolveParameters
} from './index';
import { addressSpace } from './example';
import { physicalPlan } from './physical-example';

export const galleryGrammar = {
	archetypes: [
		{
			id: 'gallery',
			weight: 1,
			ports: [
				{ id: 'exit', type: 'walkway', direction: 'east' },
				{ id: 'entry', type: 'walkway', direction: 'west' }
			]
		}
	],
	neighbors: [
		{
			from: { archetypeId: 'gallery', portId: 'exit' },
			to: { archetypeId: 'gallery', portId: 'entry' }
		}
	]
};

export function constraintFixture() {
	const addressed = addressSpaceOp.run(physicalPlan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = addressed.value;
	const base = site.space.cells[0];
	const across = required(
		readNeighbors(site.space, base.id).find((cell) => site.space.cell(cell)?.level === 0),
		'ground neighbor'
	);
	const above = required(
		readNeighbors(site.space, base.id).find((cell) => site.space.cell(cell)?.level === 1),
		'upper neighbor'
	);
	const removed = required(
		site.space.cells.find(({ level, id }) => level === 0 && id !== base.id && id !== across),
		'occupied deletion address'
	).id;
	const parameters = {
		mode: 'cells',
		grammar: galleryGrammar,
		graph: {
			cells: [
				{ id: base.id, frozenArchetypeId: 'gallery' },
				{ id: across },
				{ id: above },
				{ id: removed, excluded: true }
			],
			edges: [
				{ from: { cellId: base.id, direction: 'east' }, to: { cellId: across, direction: 'west' } }
			]
		},
		effects: [{ archetype: 'gallery', action: 'occupy', owner: 'new' }],
		merges: [{ into: 'existing', owners: ['existing', 'new'] }]
	} satisfies ConstraintSolveParameters;
	const occupancy = new Map([
		[base.id, 'existing'],
		[removed, 'delete']
	]);
	const makeDoc = (constraints: ConstraintSolveParameters = parameters) =>
		createArchitecturePipelineDoc({
			addressSpace,
			constraints,
			system: 'stack',
			suggestions: false
		});
	const options = {
		seed: 11,
		inputs: {
			plan: { value: physicalPlan, revision: 'constraint-plan/1' },
			occupancy: { value: occupancy, revision: 'constraint-occupancy/1' },
			placed: { value: [], revision: 'constraint-empty/1' }
		}
	};
	return { makeDoc, options, parameters, base: base.id, across, above, removed, site };
}
