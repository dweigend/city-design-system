import type {
	CellConstraintGraph,
	AssemblyConflict,
	ConstraintSolverParameters,
	SeedAssemblyPort
} from '../../core/constraint-solver';
import { readNeighbors } from '../../domain/address-space';
import type { ConstraintEffect, ConstraintInput, ConstraintMerge } from './constraint-edits';

export type ConstraintSolveParameters = ConstraintSolverParameters &
	Readonly<{
		effects?: readonly ConstraintEffect[];
		merges?: readonly ConstraintMerge[];
	}> &
	(
		| Readonly<{ mode: 'cells'; graph: CellConstraintGraph }>
		| Readonly<{
				mode: 'ports';
				/** Target addresses in placement order. */
				cells: readonly string[];
				/** A seed can name its occupied anchor. */
				seeds: readonly (SeedAssemblyPort & Readonly<{ cell?: string }>)[];
				/** A positive score by target archetype, with zero used to block a target. */
				field?: Readonly<Record<string, number>>;
		  }>
	);

const isArray = (value: unknown): boolean => Array.isArray(value);

function validateCellEdges(input: ConstraintInput, edges: CellConstraintGraph['edges']) {
	for (const edge of edges) {
		const from = edge?.from?.cellId;
		const to = edge?.to?.cellId;
		if (!from || !to || !readNeighbors(input.site.space, from).includes(to))
			throw new RangeError('Cell constraint does not follow a shared face');
	}
}

export function validateCellGraph(input: ConstraintInput, graph: CellConstraintGraph | undefined) {
	if (!graph || !isArray(graph.cells) || !isArray(graph.edges))
		throw new RangeError('Expected an addressed cell graph');
	for (const cell of graph.cells)
		if (!input.site.space.cell(cell?.id))
			throw new RangeError(`Unknown constraint cell ${cell?.id}`);
	validateCellEdges(input, graph.edges);
}

export function validatePortCells(input: ConstraintInput, cells: readonly string[]) {
	if (
		!isArray(cells) ||
		new Set(cells).size !== cells.length ||
		cells.some((cell) => !input.site.space.cell(cell) || input.occupancy.has(cell))
	)
		throw new RangeError('Port assembly requires distinct empty target addresses');
}

export function readPortConflicts(
	input: ConstraintInput,
	{ seeds, cells }: Extract<ConstraintSolveParameters, { mode: 'ports' }>
): AssemblyConflict {
	const anchors = new Map<string, string>();
	if (isArray(seeds))
		for (const seed of seeds) {
			if (!seed?.cell) continue;
			if (!input.occupancy.has(seed.cell))
				throw new RangeError(`Seed port anchor ${seed.cell} is not occupied`);
			anchors.set(seed.id, seed.cell);
		}
	return ({ from }, placements) => {
		const origin =
			from.placementIndex === undefined ? anchors.get(from.id) : cells[from.placementIndex];
		return (
			origin !== undefined &&
			!readNeighbors(input.site.space, origin).includes(cells[placements.length])
		);
	};
}
