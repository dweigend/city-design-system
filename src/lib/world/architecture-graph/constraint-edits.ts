import { bounds } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readClusters, type AddressCell } from '../../domain/address-space';
import { moduleOccupancy, type Occupancy } from '../../domain/module-body';
import { readFoundedOccupancy } from './foundations';
import type { ArchitectureSite } from '../architecture-site';

export type OccupancyDelta = Readonly<{ cell: string; from: string | null; to: string | null }>;
export type ConstraintEffect = Readonly<{ archetype: string }> &
	({ action: 'keep' | 'delete' } | { action: 'occupy'; owner?: string });
export type ConstraintMerge = Readonly<{ into: string; owners: readonly string[] }>;
export type ConstraintInput = Readonly<{ site: ArchitectureSite; occupancy: Occupancy }>;

const sorted = (keys: Iterable<string>) => [...keys].sort();

function alignedBox(cell?: AddressCell) {
	if (!cell) return false;
	const { faces } = cell;
	const axes = /* Exact arithmetic: the three world coordinate axes. */ [0, 1, 2] as const;
	const extent = bounds(faces.flatMap(({ loop }) => loop));
	return (
		extent &&
		axes.every((axis) =>
			[extent.min, extent.max].every((corner) =>
				faces.some(({ loop }) => loop.every((point) => point[axis] === corner[axis]))
			)
		) &&
		faces.every(({ normal }) => axes.some((axis) => Math.abs(normal[axis]) === 1))
	);
}

function readSources(occupancy: Map<string, string>, { owners, into }: ConstraintMerge) {
	const sources = new Set(owners);
	if (
		!into ||
		sources.size !== owners.length ||
		sources.size < /* Exact arithmetic: a merge joins at least two owners. */ 2
	)
		throw new RangeError('Merge requires a destination and multiple distinct owners');
	if (!sources.has(into) && [...occupancy.values()].includes(into))
		throw new RangeError(`Merge destination ${into} is already occupied`);
	return sources;
}

function mergeCells(
	site: ArchitectureSite,
	occupancy: Map<string, string>,
	frozen: ReadonlySet<string>,
	merge: ConstraintMerge
) {
	const sources = readSources(occupancy, merge);
	const { into } = merge;
	const selected = [...occupancy].filter(([, owner]) => sources.has(owner));
	const cells = selected.map(([cell]) => cell);
	if (
		new Set(selected.map(([, owner]) => owner)).size !== sources.size ||
		cells.some((id) => !alignedBox(site.space.cell(id))) ||
		readClusters(site.space, () => true, cells).length !== 1
	)
		throw new RangeError('Merge requires existing face-connected grid-aligned bodies');
	for (const [cell, from] of selected) {
		if (frozen.has(cell) && from !== into) throw new RangeError(`Cannot merge frozen cell ${cell}`);
		occupancy.set(cell, into);
	}
}

function applyEffect(
	occupancy: Map<string, string>,
	cell: string,
	effect: ConstraintEffect | undefined,
	node: string
) {
	switch (effect?.action) {
		case undefined:
		case 'keep':
			return;
		case 'delete':
			occupancy.delete(cell);
			return;
		case 'occupy':
			occupancy.set(cell, effect.owner ?? encodeKey([node, effect.archetype, cell]));
			return;
		default:
			throw new RangeError(`Unknown occupancy action at ${cell}`);
	}
}

function validateOccupancy(
	input: ConstraintInput,
	occupancy: Map<string, string>,
	changed: readonly OccupancyDelta[]
) {
	const owners = new Set(changed.flatMap(({ from, to }) => [from, to]));
	const site = { space: input.site.space, rights: input.site.rights ?? [] };
	for (const [owner, entries] of Map.groupBy([...occupancy], ([, owner]) => owner)) {
		if (!owners.has(owner)) continue;
		const cells = entries.map(([cell]) => cell);
		if (
			readClusters(site.space, () => true, cells).length !== 1 ||
			!moduleOccupancy.hasBuildingRights(site, cells)
		)
			throw new RangeError(`Edited body ${owner} is disconnected or lacks building rights`);
	}
}

function readConstraintEffects(entries?: readonly ConstraintEffect[]) {
	const effects = new Map(entries?.map((effect) => [effect.archetype, effect]));
	if (entries && effects.size !== entries.length)
		throw new RangeError('Duplicate archetype effects');
	return effects;
}

function proposeConstraintEdits(
	input: ConstraintInput,
	resolved: readonly Readonly<{ cellId: string; archetypeId: string }>[],
	excluded: readonly string[],
	frozen: ReadonlySet<string>,
	params: Readonly<{ effects?: readonly ConstraintEffect[]; merges?: readonly ConstraintMerge[] }>,
	node: string
) {
	const effects = readConstraintEffects(params.effects);
	const edited = new Map(input.occupancy);
	const deleted = new Set(excluded);
	const occupied = new Set<string>();
	for (const cell of excluded) edited.delete(cell);
	for (const { cellId, archetypeId } of resolved) {
		if (frozen.has(cellId)) continue;
		const effect = effects.get(archetypeId);
		if (effect?.action === 'delete') deleted.add(cellId);
		applyEffect(edited, cellId, effect, node);
		if (effect?.action === 'occupy') occupied.add(cellId);
	}
	for (const merge of params.merges ?? []) mergeCells(input.site, edited, frozen, merge);
	return { edited, deleted, occupied };
}

function reconcileFoundations(
	input: ConstraintInput,
	edited: Occupancy,
	frozen: ReadonlySet<string>,
	deleted: ReadonlySet<string>,
	occupied: ReadonlySet<string>
) {
	const occupancy = readFoundedOccupancy(input.site, edited);
	for (const cell of frozen)
		if (occupancy.get(cell) !== input.occupancy.get(cell))
			throw new RangeError(`Foundation derivation would change frozen cell ${cell}`);
	for (const cell of deleted)
		if (occupancy.has(cell))
			throw new RangeError(`Foundation derivation would restore deleted cell ${cell}`);
	for (const cell of occupied)
		if (occupancy.get(cell) !== edited.get(cell))
			throw new RangeError(`Foundation derivation would change explicitly occupied cell ${cell}`);
	return occupancy;
}

export function applyConstraintEdits(
	input: ConstraintInput,
	resolved: readonly Readonly<{ cellId: string; archetypeId: string }>[],
	excluded: readonly string[],
	frozen: ReadonlySet<string>,
	params: Readonly<{ effects?: readonly ConstraintEffect[]; merges?: readonly ConstraintMerge[] }>,
	node: string
) {
	const { edited, deleted, occupied } = proposeConstraintEdits(
		input,
		resolved,
		excluded,
		frozen,
		params,
		node
	);
	const occupancy = reconcileFoundations(input, edited, frozen, deleted, occupied);
	const cells = sorted(new Set([...input.occupancy.keys(), ...occupancy.keys()]));
	const delta = cells.flatMap((cell) => {
		const from = input.occupancy.get(cell) ?? null;
		const to = occupancy.get(cell) ?? null;
		return from === to ? [] : [{ cell, from, to }];
	});
	validateOccupancy(input, occupancy, delta);
	return { occupancy, delta };
}
