import {
	defineAssemblyGrammar,
	type AssemblyGrammar,
	type AssemblyGrammarSpec,
	type CellConstraintGraph,
	type CellEdge,
	type ModuleArchetype
} from './index';

export function archetype(id: string, weight = 1): ModuleArchetype {
	return {
		id,
		weight,
		ports: [
			{ id: 'exit', type: 'connector', direction: 'out' },
			{ id: 'entry', type: 'connector', direction: 'in' }
		]
	};
}

export function rule(from: string, to: string) {
	return { from: { archetypeId: from, portId: 'exit' }, to: { archetypeId: to, portId: 'entry' } };
}

export function edge(from: string, to: string): CellEdge {
	return { from: { cellId: from, direction: 'out' }, to: { cellId: to, direction: 'in' } };
}

export function grammar(spec: AssemblyGrammarSpec): AssemblyGrammar {
	const result = defineAssemblyGrammar(spec);
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

export const cycleGrammar = grammar({
	archetypes: [archetype('a', 100), archetype('b', 100), archetype('c')],
	neighbors: [rule('a', 'b'), rule('b', 'a'), rule('c', 'c')]
});

export const cycle: CellConstraintGraph = {
	cells: [{ id: 'z' }, { id: 'a' }, { id: 'm' }],
	edges: [edge('z', 'a'), edge('a', 'm'), edge('m', 'z')]
};

export const oneSlice = { stepLimit: 1000, sliceSteps: 1000 };
export const singleStep = { ...oneSlice, sliceSteps: 1 };

export function jsonRoundTrip<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}
