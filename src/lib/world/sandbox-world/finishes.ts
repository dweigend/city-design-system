import { createWorldReference, encodeKey } from '../../core/ref';
import type { FinishOverride } from '../../domain/sandbox-document';
import { readHouseGeometryParts, type HouseGeometryPart } from '../house';
import type { PlacedSandboxHouse } from './house';

const legacyCellPart = /^(.+)\/(?:envelope\/datum|body\/(?:datum|storey)|capsule)\/(-?\d+)$/;
const legacyCellRoof = /^(.+)\/roof$/;

function localPartId(house: PlacedSandboxHouse, key: string) {
	try {
		const parsed: unknown = JSON.parse(key);
		if (
			Array.isArray(parsed) &&
			parsed.length === 2 &&
			parsed[0] === house.id &&
			typeof parsed[1] === 'string'
		)
			return parsed[1];
	} catch {
		return undefined;
	}
}

function resolveParts(
	house: PlacedSandboxHouse,
	partId: string,
	parts: readonly HouseGeometryPart[]
) {
	const exact = parts.find(({ id }) => id === partId);
	if (exact) return [exact];
	const wall = legacyCellPart.exec(partId);
	const roof = wall ? undefined : legacyCellRoof.exec(partId);
	const cellId = (wall || roof)?.[1];
	if (!cellId) return [];
	const cell = house.cells.find(({ id }) => id === cellId);
	if (!cell) return [];
	if (wall) {
		const storey = Number(wall[2]) - house.space.datumIndex;
		if (storey < cell.fromStorey || storey >= cell.toStorey) return [];
	}
	const ids = house.bodiesByCell.get(cellId);
	const bodyParts = parts.filter(
		(part) => 'body' in part && part.body && ids?.some((id) => id === part.body)
	);
	if (roof) {
		const caps = bodyParts.filter((part) => part.layer === 'roofs');
		const capped = new Set(caps.map((part) => 'body' in part && part.body));
		return [
			...caps,
			...bodyParts.filter(
				(part) => part.layer === 'bodies' && part.slot === 'roof' && !capped.has(part.body)
			)
		];
	}
	return bodyParts.filter((part) => part.layer === 'bodies' && part.slot !== 'roof');
}

export function readHousePart(house: PlacedSandboxHouse, world: string, key: string) {
	const partId = localPartId(house, key);
	if (!partId) return undefined;
	const [match] = resolveParts(house, partId, [...readHouseGeometryParts(house.build)]);
	return (
		match && {
			partId: match.id,
			slot: match.slot,
			ref: createWorldReference(world, 'house-part', key)
		}
	);
}

/** Resolves legacy cell/storey keys against the current fit for painting. The saved addresses
 * stay intact across redo and refits. Exact current addresses take precedence over aliases. */
export function readHouseFinishOverrides(
	house: PlacedSandboxHouse,
	overrides: readonly FinishOverride[]
): readonly FinishOverride[] {
	const legacy = overrides.flatMap((finish) => {
		const part = localPartId(house, finish.ref.key);
		return part && (legacyCellPart.test(part) || legacyCellRoof.test(part))
			? [{ part, finish }]
			: [];
	});
	if (!legacy.length) return overrides;
	const parts = [...readHouseGeometryParts(house.build)];
	const mapped = legacy.flatMap(({ part, finish }) =>
		resolveParts(house, part, parts).map(({ id }) => ({
			...finish,
			ref: createWorldReference(finish.ref.world, 'house-part', encodeKey([house.id, id]))
		}))
	);
	return [...mapped, ...overrides];
}
