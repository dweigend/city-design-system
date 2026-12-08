import { createWorldReference, encodeKey } from '../../core/ref';
import { readStoreyElevation } from '../../domain/cell-space';
import type { FinishOverride } from '../../domain/sandbox-document';
import { readHouseGeometryParts } from '../house';
import type { PlacedSandboxHouse } from './house';

const bodyPartBand = /^(bodies\/.+)\/datum\/(-?\d+)$/;
const layers = new Set([
	'bodies',
	'shells',
	'spans',
	'roofs',
	'rims',
	'canopies',
	'openings',
	'plantings',
	'frameBars',
	'structureBars',
	'fields',
	'assets'
]);

type StoreyBand = Readonly<{ datumIndex: number; bottomZ: number; topZ: number }>;
type ResolvedFinish = FinishOverride & Readonly<{ band?: StoreyBand }>;

export function localPartId(houseId: string, key: string): string | undefined {
	try {
		const parsed: unknown = JSON.parse(key);
		if (
			Array.isArray(parsed) &&
			parsed.length === 2 &&
			parsed[0] === houseId &&
			typeof parsed[1] === 'string'
		)
			return parsed[1];
	} catch {
		return undefined;
	}
}

export function isHouseSurfaceId(id: string) {
	const separator = id.indexOf('/');
	return separator >= 0 && separator < id.length - 1 && layers.has(id.slice(0, separator));
}

export function readHousePart(house: PlacedSandboxHouse, world: string, key: string) {
	const partId = localPartId(house.id, key);
	if (!partId) return undefined;
	const band = bodyPartBand.exec(partId);
	const id = band?.[1] ?? partId;
	const match = [...readHouseGeometryParts(house.build)].find((part) => part.id === id);
	if (!match) return undefined;
	const ref = createWorldReference(world, 'house-part', key);
	if (!band) return { partId, slot: match.slot, ref };
	if (match.layer !== 'bodies' || match.slot === 'roof') return undefined;
	const datumIndex = Number(band[2]);
	const storey = datumIndex - house.space.datumIndex;
	if (!Number.isSafeInteger(storey) || storey < 0 || storey >= house.space.storeyCount)
		return undefined;
	const bottomZ = readStoreyElevation(house.space, storey);
	const topZ = readStoreyElevation(house.space, storey + 1);
	const body = house.build.geometry.bodies.find(({ id: bodyId }) => bodyId === match.body);
	if (!body || bottomZ >= body.bounds.max[2] || topZ <= body.bounds.min[2]) return undefined;
	return { partId, slot: match.slot, ref, band: { datumIndex, bottomZ, topZ } };
}

/** Resolves canonical body-band finishes against the current storey window for projection. */
export function readHouseFinishOverrides(
	house: PlacedSandboxHouse,
	overrides: readonly FinishOverride[]
): readonly ResolvedFinish[] {
	return overrides.flatMap((finish): ResolvedFinish[] => {
		const partId = localPartId(house.id, finish.ref.key);
		const base = partId && bodyPartBand.exec(partId)?.[1];
		if (!base) return [finish];
		const target = readHousePart(house, finish.ref.world, finish.ref.key);
		if (!target?.band) return [];
		return [
			{
				...finish,
				band: target.band,
				ref: createWorldReference(finish.ref.world, 'house-part', encodeKey([house.id, base]))
			}
		];
	});
}
