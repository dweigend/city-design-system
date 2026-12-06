import { expect, test } from 'bun:test';
import { Random } from '../random';
import { defineAssemblyGrammar, resolveCellConstraints } from './index';
import { archetype, edge, grammar, oneSlice, rule } from './fixtures.test';

test('validates and detaches unordered, weighted archetypes and directional port rules', () => {
	const archetypes = [archetype('β', 1.5), archetype('A', Number.MAX_VALUE)];
	const neighbors = [rule('β', 'A')];
	const result = defineAssemblyGrammar({ archetypes, neighbors });
	archetypes.reverse();
	neighbors.pop();
	expect(result.ok && result.value.archetypes.map(({ id }) => id)).toEqual(['A', 'β']);
	expect(result.ok && result.value.neighbors).toEqual([rule('β', 'A')]);
	expect(result.ok && Object.isFrozen(result.value.archetypes[0].ports[0])).toBe(true);
});

test('rejects duplicate IDs, invalid weights, malformed ports and unknown rule addresses', () => {
	expect(
		defineAssemblyGrammar({ archetypes: [archetype('a'), archetype('a')], neighbors: [] })
	).toMatchObject({
		ok: false,
		code: 'invalid-archetype'
	});
	for (const weight of [0, -1, NaN, Infinity])
		expect(
			defineAssemblyGrammar({ archetypes: [archetype('a', weight)], neighbors: [] })
		).toMatchObject({
			ok: false,
			code: 'invalid-archetype'
		});
	const invalidPort = { ...archetype('a'), ports: [{ id: 'entry', type: '', direction: 'in' }] };
	expect(defineAssemblyGrammar({ archetypes: [invalidPort], neighbors: [] })).toMatchObject({
		ok: false,
		code: 'invalid-port'
	});
	expect(
		defineAssemblyGrammar({ archetypes: [archetype('a')], neighbors: [rule('a', 'b')] })
	).toMatchObject({
		ok: false,
		code: 'invalid-neighbor'
	});
});

test('propagates backward through directed edges and leaves frozen cells and exclusions intact', () => {
	const assembly = grammar({
		archetypes: [archetype('a'), archetype('b')],
		neighbors: [rule('a', 'b')]
	});
	const rng = Random.create();
	const result = resolveCellConstraints(
		{
			cells: [
				{ id: 'target', frozenArchetypeId: 'b' },
				{ id: 'source' },
				{ id: 'deleted', excluded: true }
			],
			edges: [edge('source', 'target'), edge('target', 'deleted')]
		},
		assembly,
		rng,
		{ budget: oneSlice }
	);
	expect(result).toMatchObject({
		status: 'resolved',
		output: {
			assignments: [
				{ cellId: 'source', archetypeId: 'a' },
				{ cellId: 'target', archetypeId: 'b' }
			],
			excludedCellIds: ['deleted'],
			randomState: rng.state
		}
	});
});

test('rejects frozen deletions, unknown frozen values and edges to undeclared cells', () => {
	const assembly = grammar({ archetypes: [archetype('a')], neighbors: [] });
	const rng = Random.create();
	for (const cell of [
		{ id: 'x', frozenArchetypeId: 'a', excluded: true },
		{ id: 'x', frozenArchetypeId: 'unknown' }
	]) {
		expect(resolveCellConstraints({ cells: [cell], edges: [] }, assembly, rng)).toMatchObject({
			status: 'invalid-input',
			code: 'invalid-cell'
		});
	}
	expect(
		resolveCellConstraints({ cells: [{ id: 'x' }], edges: [edge('x', 'unknown')] }, assembly, rng)
	).toMatchObject({
		status: 'invalid-input',
		code: 'invalid-edge'
	});
});

test('propagates sign bits and archetypes across three Uint32 words', () => {
	const ids = Array.from({ length: 70 }, (_, index) => String(index).padStart(2, '0'));
	const assembly = grammar({
		archetypes: ids.map((id) => archetype(id)),
		neighbors: [rule('31', '63'), rule('63', '69')]
	});
	const result = resolveCellConstraints(
		{
			cells: [{ id: 'c', frozenArchetypeId: '69' }, { id: 'b' }, { id: 'a' }],
			edges: [edge('b', 'c'), edge('a', 'b')]
		},
		assembly,
		Random.create()
	);
	expect(result).toMatchObject({
		status: 'resolved',
		output: {
			assignments: [
				{ cellId: 'a', archetypeId: '31' },
				{ cellId: 'b', archetypeId: '63' },
				{ cellId: 'c', archetypeId: '69' }
			]
		}
	});
});

test('enforces explicit port selectors and uses diagonal support on self-edges', () => {
	const assembly = grammar({
		archetypes: [archetype('a'), archetype('b')],
		neighbors: [rule('a', 'b'), rule('b', 'a'), rule('b', 'b')]
	});
	const graph = { cells: [{ id: 'x' }], edges: [edge('x', 'x')] };
	expect(resolveCellConstraints(graph, assembly, Random.create())).toMatchObject({
		status: 'resolved',
		output: { assignments: [{ cellId: 'x', archetypeId: 'b' }] }
	});
	const [loop] = graph.edges;
	graph.edges = [{ ...loop, from: { ...loop.from, portId: 'entry' } }];
	expect(resolveCellConstraints(graph, assembly, Random.create()).status).toBe('unsatisfiable');
});

test('collapses the lowest weighted entropy first and breaks ties by cell ID', () => {
	const rng = Random.create({ seed: 1 });
	const a = { id: 'a' };
	const z = { id: 'z' };
	const equal = grammar({ archetypes: [archetype('a'), archetype('b')], neighbors: [] });
	expect(resolveCellConstraints({ cells: [z, a], edges: [] }, equal, rng)).toMatchObject({
		status: 'resolved',
		output: {
			assignments: [
				{ cellId: 'a', archetypeId: 'b' },
				{ cellId: 'z', archetypeId: 'a' }
			]
		}
	});

	const side = { id: 'side', type: 'connector', direction: 'side' };
	const anchorRule = rule('a', 'anchor');
	const weighted = grammar({
		archetypes: [
			{ ...archetype('a'), ports: [...archetype('a').ports, side] },
			archetype('anchor'),
			archetype('b'),
			{ ...archetype('c', 100), ports: [side] }
		],
		neighbors: [
			anchorRule,
			rule('b', 'anchor'),
			{ ...anchorRule, from: { archetypeId: 'a', portId: side.id } },
			{ ...anchorRule, from: { archetypeId: 'c', portId: side.id } }
		]
	});
	const graph = {
		cells: [z, { id: 'anchor', frozenArchetypeId: 'anchor' }, a],
		edges: [
			edge('a', 'anchor'),
			{ ...edge('z', 'anchor'), from: { cellId: 'z', direction: 'side' } }
		]
	};
	expect(resolveCellConstraints(graph, weighted, rng)).toMatchObject({
		status: 'resolved',
		output: {
			assignments: [
				{ cellId: 'a', archetypeId: 'a' },
				{ cellId: 'anchor', archetypeId: 'anchor' },
				{ cellId: 'z', archetypeId: 'c' }
			]
		}
	});
});
