import { createWorldReference, encodeKey } from '../../core/ref';
import { readStoreyElevation } from '../../domain/cell-space';
import type { FinishOverride } from '../../domain/sandbox-document';
import { readHouseGeometryParts, type HouseGeometryPart } from '../house';
import type { PlacedSandboxHouse } from './house';

const legacyCellPart = /^(.+)\/(?:envelope\/datum|body\/(?:datum|storey)|capsule)\/(-?\d+)$/;
const legacyCellRoof = /^(.+)\/roof$/;
const bodyPartBand = /^(bodies\/.+)\/datum\/(-?\d+)$/;

type StoreyBand = Readonly<{ datumIndex: number; bottomZ: number; topZ: number }>;
type ResolvedPart = Readonly<{ id: string; slot: string; band?: StoreyBand }>;
type ResolvedFinish = FinishOverride & Readonly<{ band?: StoreyBand }>;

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
): readonly ResolvedPart[] {
	const exact = parts.find(({ id }) => id === partId);
	if (exact) return [exact];
	const body = bodyPartBand.exec(partId);
	const wall = body ?? legacyCellPart.exec(partId);
	const roof = wall ? undefined : legacyCellRoof.exec(partId);
	const bodyPart = body && parts.find(({ id }) => id === body[1]);
	if (body && (!bodyPart || bodyPart.layer !== 'bodies' || bodyPart.slot === 'roof')) return [];
	const cellId =
		bodyPart && bodyPart.layer === 'bodies'
			? [...house.bodiesByCell].find(([, ids]) => ids.some((id) => id === bodyPart.body))?.[0]
			: (wall ?? roof)?.[1];
	if (!cellId) return [];
	const cell = house.cells.find(({ id }) => id === cellId);
	if (!cell) return [];
	const datumIndex = Number(wall?.[2]);
	const storey = datumIndex - house.space.datumIndex;
	if (wall && (storey < cell.fromStorey || storey >= cell.toStorey)) return [];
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
	const band = {
		datumIndex,
		bottomZ: readStoreyElevation(house.space, storey),
		topZ: readStoreyElevation(house.space, storey + 1)
	};
	if (bodyPart) return [{ id: bodyPart.id, slot: bodyPart.slot, band }];
	return bodyParts
		.filter((part) => part.layer === 'bodies' && part.slot !== 'roof')
		.map(({ id, slot }) => ({ id, slot, band }));
}

export function readHousePart(house: PlacedSandboxHouse, world: string, key: string) {
	const partId = localPartId(house, key);
	if (!partId) return undefined;
	const [match] = resolveParts(house, partId, [...readHouseGeometryParts(house.build)]);
	return (
		match && {
			partId: match.band ? `${match.id}/datum/${match.band.datumIndex}` : match.id,
			slot: match.slot,
			...(match.band && { band: match.band }),
			ref: createWorldReference(world, 'house-part', key)
		}
	);
}

/** Resolves legacy cell/storey keys against the current fit for painting. The saved addresses
 * stay intact across redo and refits. Exact current addresses take precedence over aliases. */
export function readHouseFinishOverrides(
	house: PlacedSandboxHouse,
	overrides: readonly FinishOverride[]
): readonly ResolvedFinish[] {
	const addressed = overrides.flatMap((finish) => {
		const part = localPartId(house, finish.ref.key);
		return part &&
			(legacyCellPart.test(part) || legacyCellRoof.test(part) || bodyPartBand.test(part))
			? [{ part, finish }]
			: [];
	});
	if (!addressed.length) return overrides;
	const parts = [...readHouseGeometryParts(house.build)];
	const mapped = addressed
		.sort((a, b) => Number(bodyPartBand.test(a.part)) - Number(bodyPartBand.test(b.part)))
		.flatMap(({ part, finish }) =>
			resolveParts(house, part, parts).map(({ id, band }) => ({
				...finish,
				...(band && { band }),
				ref: createWorldReference(finish.ref.world, 'house-part', encodeKey([house.id, id]))
			}))
		);
	return [...mapped, ...overrides];
}
