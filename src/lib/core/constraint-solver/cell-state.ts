type Decision<Bits> = {
	domains: Bits[];
	cell: number;
	remaining: number[];
};

export type CellState<Bits, Queue> = {
	domains: Bits[];
	pending: Queue;
	decisions: Decision<Bits>[];
	hasContradiction: boolean;
};

export type LiveCells = CellState<Uint32Array, Set<number>>;
export type SavedCells = CellState<number[], number[]>;

function convertCellState<From, To, Queue>(
	state: CellState<From, Iterable<number>>,
	convertBits: (bits: From) => To,
	pending: Queue
): CellState<To, Queue> {
	return {
		domains: state.domains.map(convertBits),
		pending,
		decisions: state.decisions.map(({ domains, cell, remaining }) => ({
			domains: domains.map(convertBits),
			cell,
			remaining: [...remaining]
		})),
		hasContradiction: state.hasContradiction
	};
}

export function saveCells(state: LiveCells): SavedCells {
	return convertCellState(state, (bits) => [...bits], [...state.pending]);
}

export function restoreCells(saved: SavedCells): LiveCells {
	return convertCellState(saved, (bits) => Uint32Array.from(bits), new Set(saved.pending));
}
