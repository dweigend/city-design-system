import type { Random } from '../random';

export type WangTile = Readonly<{ north: string; east: string; south: string; west: string }>;

function drawChoices<T>(matches: T[], rng: Random): T[] {
	for (let index = matches.length - 1; index > 0; index--) {
		const other = Math.floor(rng.number() * (index + 1));
		[matches[index], matches[other]] = [matches[other], matches[index]];
	}
	return matches;
}

export function createWangTileGrid<T extends WangTile>(
	cols: number,
	rows: number,
	tileSet: readonly T[],
	rng: Random
): readonly (readonly T[])[] | null {
	const cellCount = cols * rows;
	const arrayLengthLimit = /* Exact arithmetic: maximum JavaScript array length. */ 0xffffffff;
	if (
		![cols, rows, cellCount].every(
			(value) => Number.isInteger(value) && value >= 0 && value <= arrayLengthLimit
		)
	)
		throw new RangeError('Expected representable nonnegative Wang grid dimensions');
	for (const tile of tileSet) {
		if (
			!tile ||
			![tile.north, tile.east, tile.south, tile.west].every((edge) => typeof edge === 'string')
		)
			throw new RangeError('Expected four string edge labels per Wang tile');
	}
	const placed: T[] = [];
	const choices: T[][] = [];
	while (placed.length < cellCount) {
		const index = placed.length;
		const above = placed[index - cols];
		const left = index % cols === 0 ? undefined : placed[index - 1];
		choices[index] ??= drawChoices(
			tileSet.filter(
				(tile) => (!above || above.south === tile.north) && (!left || left.east === tile.west)
			),
			rng
		);
		const tile = choices[index].pop();
		if (tile) {
			placed.push(tile);
		} else {
			if (index === 0) return null;
			choices.pop();
			placed.pop();
		}
	}
	return Array.from({ length: rows }, (_, row) => placed.slice(row * cols, (row + 1) * cols));
}
