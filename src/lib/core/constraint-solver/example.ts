import { Random } from '../random';
import { defineAssemblyGrammar, resolveCellConstraints, resolvePortAssembly } from './index';

export function example() {
	const grammar = defineAssemblyGrammar({
		archetypes: [
			{
				id: 'gallery',
				weight: 1,
				ports: [
					{ id: 'entrance', type: 'walkway', direction: 'west' },
					{ id: 'exit', type: 'walkway', direction: 'east' }
				]
			}
		],
		neighbors: [
			{
				from: { archetypeId: 'gallery', portId: 'exit' },
				to: { archetypeId: 'gallery', portId: 'entrance' }
			}
		]
	});
	if (!grammar.ok) throw new Error(grammar.message);

	const rng = Random.create({ seed: 1 });
	const cells = resolveCellConstraints(
		{
			cells: [{ id: 'existing', frozenArchetypeId: 'gallery' }, { id: 'addition' }],
			edges: [
				{
					from: { cellId: 'existing', direction: 'east' },
					to: { cellId: 'addition', direction: 'west' }
				}
			]
		},
		grammar.value,
		rng
	);

	const ports = resolvePortAssembly(
		[{ id: 'existing-exit', archetypeId: 'gallery', portId: 'exit' }],
		grammar.value,
		() => 1,
		rng,
		{ placementCount: 2, revision: 'unobstructed-gallery/1', conflicts: () => false }
	);
	if (cells.status !== 'resolved' || ports.status !== 'resolved')
		throw new Error('Gallery example did not resolve');
	return { cells: cells.output, assembly: ports.output };
}

if (import.meta.main) console.log(example());
