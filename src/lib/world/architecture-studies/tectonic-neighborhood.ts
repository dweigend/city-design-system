import { defaults } from '../../../config/tectonic-studies';
import type { CellEdge, CellResolution } from '../../core/constraint-solver';
import type { ConstraintSolveParameters } from '../architecture-graph';
import { baySquare, layeredBounds, readLayeredTile } from './tectonic-layered';
import { runTectonic } from './tectonic-run';
import { createTectonicSite } from './tectonic-site';
import { measureFixtureIou } from './tectonic-silhouette';

const tiles = ['air', 'plinth', 'band', 'upper'] as const;
type Tile = (typeof tiles)[number];
const width = layeredBounds[1] - layeredBounds[0] + 1;
const levelCount = defaults.stairProofStoreys;
const directions = /* Exact arithmetic: positive face-neighbor steps in XYZ. */ [
	{ from: '+x', to: '-x', step: /* Exact arithmetic: unit grid-axis vector. */ [1, 0, 0] },
	{ from: '+y', to: '-y', step: /* Exact arithmetic: unit grid-axis vector. */ [0, 1, 0] },
	{ from: '+z', to: '-z', step: /* Exact arithmetic: unit grid-axis vector. */ [0, 0, 1] }
] as const;

export const fixtureCoordinates = Array.from({ length: levelCount }, (_, level) =>
	baySquare(layeredBounds).map(([x, y]) => [x, y, level] as const)
).flat();

const reference = Object.freeze(
	fixtureCoordinates.map(([x, y, level]) => readLayeredTile([x, y], level))
);
const key = (coordinate: readonly number[]) => coordinate.join('/');
const indices = new Map(fixtureCoordinates.map((cell, index) => [key(cell), index]));
const windowCorners = /* Exact arithmetic: offsets of a 2×2×2 window around its low corner. */ [
	[0, 0, 0],
	[1, 0, 0],
	[0, 1, 0],
	[1, 1, 0],
	[0, 0, 1],
	[1, 0, 1],
	[0, 1, 1],
	[1, 1, 1]
] as const;

const shifted = ([x, y, z]: readonly number[], [dx, dy, dz]: readonly number[]) =>
	key([x + dx, y + dy, z + dz]);

function neighborhoodEdges(addresses: readonly string[]) {
	return fixtureCoordinates.flatMap((cell, index) =>
		directions.flatMap((direction) => {
			const neighbor = indices.get(shifted(cell, direction.step));
			if (neighbor === undefined) return [];
			const edge: CellEdge = {
				from: { cellId: addresses[index], direction: direction.from },
				to: { cellId: addresses[neighbor], direction: direction.to }
			};
			const from = { archetypeId: reference[index], portId: direction.from };
			const to = { archetypeId: reference[neighbor], portId: direction.to };
			return [{ edge, rule: { from, to } }];
		})
	);
}

function fixtureGrammar(edges: ReturnType<typeof neighborhoodEdges>) {
	const rules = Map.groupBy(
		edges.map(({ rule }) => rule),
		({ from, to }) => JSON.stringify([from.archetypeId, to.archetypeId, from.portId])
	);
	return {
		archetypes: tiles.map((id) => ({
			id,
			weight: reference.filter((label) => label === id).length,
			ports: directions.flatMap(({ from, to }) =>
				[from, to].map((direction) => ({ id: direction, direction, type: 'neighborhood' }))
			)
		})),
		neighbors: [...rules.values()].map(([rule]) => rule)
	};
}

function countWindows(grid: readonly Tile[]) {
	const label = (cell: readonly number[], delta: readonly number[]) => {
		const index = indices.get(shifted(cell, delta));
		if (index !== undefined) return grid[index];
		return cell[2] + delta[2] < 0 ? 'ground' : 'air';
	};
	const bounds = [layeredBounds[0] - 1, layeredBounds[1]] as const;
	const corners = Array.from({ length: levelCount + 1 }, (_, step) =>
		baySquare(bounds).map(([x, y]) => [x, y, step - 1])
	).flat();
	const patterns = Map.groupBy(corners, (cell) =>
		windowCorners.map((delta) => label(cell, delta)).join('/')
	);
	return Object.fromEntries([...patterns].map(([pattern, cells]) => [pattern, cells.length]));
}

export function readLayeredNeighborhood(seed: number) {
	const site = createTectonicSite(seed, defaults.storeyM, levelCount);
	const addresses = fixtureCoordinates.map(([x, y, level]) => site.cell([x, y], level));
	const edges = neighborhoodEdges(addresses);
	const grammar = fixtureGrammar(edges);
	const pinned = fixtureCoordinates.map(
		([x, y, level]) => level < levelCount - 1 || readLayeredTile([x, y], level - 1) !== 'upper'
	);
	const initial = new Map(
		addresses.flatMap((address, i) =>
			pinned[i] && reference[i] !== 'air' ? [[address, reference[i]] as const] : []
		)
	);
	const constraints: ConstraintSolveParameters = {
		mode: 'cells',
		grammar,
		graph: {
			cells: addresses.map((id, i) => ({
				id,
				...(pinned[i] && { frozenArchetypeId: reference[i] })
			})),
			edges: edges.map(({ edge }) => edge)
		},
		effects: [
			{ archetype: 'air', action: 'delete' },
			...tiles.slice(1).map((owner) => ({ archetype: owner, action: 'occupy' as const, owner }))
		]
	};
	const evaluated = runTectonic(seed, site, { occupancy: initial, constraints });
	const { cells } = evaluated.constraintResolution as { cells: CellResolution };
	const assigned = new Map(
		cells.assignments.map(({ cellId, archetypeId }) => [cellId, archetypeId as Tile])
	);
	const resolved = addresses.map((id) => assigned.get(id) ?? 'air');
	return {
		reference: reference.slice(),
		resolved,
		grammar,
		windowCounts: countWindows(reference),
		count: width * width * levelCount,
		gravity: evaluated.gravity,
		delta: evaluated.constraintDelta,
		measurements: measureFixtureIou(fixtureCoordinates, reference, resolved)
	};
}
