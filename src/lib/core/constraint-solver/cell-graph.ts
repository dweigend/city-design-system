import type { CellSupport } from './cell-support';
import type { CompiledGrammar } from './grammar';
import { invalidInput } from './slice';
import { compareId, isId, isList, isRecord } from './validation';

export type ConstraintCell = Readonly<{
	id: string;
	frozenArchetypeId?: string;
	excluded?: boolean;
}>;
export type CellEndpoint = Readonly<{ cellId: string; direction: string; portId?: string }>;
export type CellEdge = Readonly<{ from: CellEndpoint; to: CellEndpoint }>;
export type CellConstraintGraph = Readonly<{
	cells: readonly ConstraintCell[];
	edges: readonly CellEdge[];
}>;

export type CellArc = Readonly<{ cell: number; neighbor: number; support: CellSupport }>;

function readCell(
	value: unknown,
	archetypeIndices: ReadonlyMap<string, number>
): ConstraintCell | undefined {
	if (!isRecord(value) || !isId(value.id)) return;
	const { id, excluded, frozenArchetypeId } = value;
	if (excluded !== undefined && typeof excluded !== 'boolean') return;
	if (frozenArchetypeId === undefined) return excluded ? { id, excluded } : { id };
	if (isId(frozenArchetypeId) && archetypeIndices.has(frozenArchetypeId) && !excluded)
		return { id, frozenArchetypeId };
}

function readCells(values: readonly unknown[], archetypeIndices: ReadonlyMap<string, number>) {
	const ids = new Set<string>();
	const cells: ConstraintCell[] = [];
	for (const value of values) {
		const cell = readCell(value, archetypeIndices);
		if (!cell || ids.has(cell.id)) return;
		ids.add(cell.id);
		cells.push(cell);
	}
	return { ids, cells: cells.sort((a, b) => compareId(a.id, b.id)) };
}

function readEndpoint(value: unknown, ids: ReadonlySet<string>): CellEndpoint | undefined {
	if (!isRecord(value) || !isId(value.cellId) || !ids.has(value.cellId) || !isId(value.direction))
		return;
	const { cellId, direction, portId } = value;
	if (portId === undefined) return { cellId, direction };
	if (isId(portId)) return { cellId, direction, portId };
}

function readEdges(values: readonly unknown[], ids: ReadonlySet<string>) {
	const edges = new Map<string, CellEdge>();
	for (const value of values) {
		if (!isRecord(value)) return;
		const from = readEndpoint(value.from, ids);
		const to = readEndpoint(value.to, ids);
		if (!from || !to) return;
		const edge = { from, to };
		const key = JSON.stringify(edge);
		if (edges.has(key)) return;
		edges.set(key, edge);
	}
	return [...edges].sort(([a], [b]) => compareId(a, b)).map(([, edge]) => edge);
}

function createArcs(
	cells: readonly ConstraintCell[],
	edges: readonly CellEdge[],
	supports: CompiledGrammar['cellSupports']
) {
	const indices = new Map(cells.map(({ id }, index) => [id, index]));
	const arcs: CellArc[] = [];
	const watchers: number[][] = cells.map(() => []);
	function addArc(cell: number, neighbor: number, support: CellSupport) {
		watchers[neighbor].push(arcs.length);
		arcs.push({ cell, neighbor, support });
	}
	for (const edge of edges) {
		const from = indices.get(edge.from.cellId);
		const to = indices.get(edge.to.cellId);
		if (from === undefined || to === undefined) continue;
		const { forward, reverse } = supports(edge.from, edge.to);
		addArc(from, to, forward);
		if (from !== to) addArc(to, from, reverse);
	}
	return { arcs, watchers };
}

export function readCellGraph(graph: CellConstraintGraph, compiled: CompiledGrammar) {
	if (!isRecord(graph) || !isList(graph.cells) || !isList(graph.edges))
		return invalidInput('invalid-cell', 'Expected cell and edge lists');
	const { archetypeIndices, grammar, cellSupports } = compiled;
	const declared = readCells(graph.cells, archetypeIndices);
	if (!declared)
		return invalidInput(
			'invalid-cell',
			'Expected unique cells and known frozen archetypes on included cells'
		);
	const edges = readEdges(graph.edges, declared.ids);
	if (!edges)
		return invalidInput('invalid-edge', 'Expected distinct directed edges between declared cells');
	const cells = declared.cells.filter(({ excluded }) => !excluded);
	return {
		status: 'ready' as const,
		cells,
		excluded: declared.cells.filter(({ excluded }) => excluded).map(({ id }) => id),
		frozen: cells.map(({ frozenArchetypeId }) =>
			frozenArchetypeId === undefined ? undefined : archetypeIndices.get(frozenArchetypeId)
		),
		inputKey: JSON.stringify(['cell-constraints/1', grammar, declared.cells, edges]),
		...createArcs(cells, edges, cellSupports)
	};
}

export type CompiledCellGraph = Extract<ReturnType<typeof readCellGraph>, { status: 'ready' }>;
