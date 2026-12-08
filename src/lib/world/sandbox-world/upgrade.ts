import { createWorldReference, encodeKey } from '../../core/ref';
import type { FinishOverride, SandboxPlacement } from '../../domain/sandbox-document';
import { readHouseGeometryParts, styleIds, type HouseGeometryPart } from '../house';
import { isHouseSurfaceId, localPartId } from './finishes';
import type { PlacedSandboxHouse, SandboxHouseResult } from './house';

const legacyWall = /^(.+)\/(?:envelope\/datum|body\/(?:datum|storey)|capsule)\/(-?\d+)$/;
const legacyRoof = /^(.+)\/roof$/;
const legacyDress = /^(.+)\/(openings|rims|canop(?:y|ies))$/;
const dressLayers = new Set(['openings', 'rims', 'canopies']);
const assetIds = new Map(
	styleIds.map((style) => [`house/court-${style}`, `house/courtyard-${style}`])
);

export function upgradeAssetId(id: string) {
	return assetIds.get(id) ?? id;
}

function readSurfaces(house: PlacedSandboxHouse) {
	const parts = [
		...readHouseGeometryParts(
			house.build,
			(layer) => layer === 'bodies' || layer === 'roofs' || dressLayers.has(layer)
		)
	];
	return Map.groupBy(parts, (part) => ('body' in part ? part.body : undefined));
}

function canonicalParts(parts: readonly HouseGeometryPart[], roof: boolean) {
	if (!roof) return parts.filter(({ layer, slot }) => layer === 'bodies' && slot !== 'roof');
	const caps = parts.filter(({ layer }) => layer === 'roofs');
	return caps.length
		? caps
		: parts.filter(({ layer, slot }) => layer === 'bodies' && slot === 'roof');
}

export function upgradeFinishes(
	placement: SandboxPlacement,
	resolve: (placement: SandboxPlacement) => SandboxHouseResult | undefined
) {
	const { host, finishOverrides } = placement;
	if (host.kind !== 'parcel' || !finishOverrides) return { finishes: [] };
	const houseId = 'house/' + host.id;
	let house: PlacedSandboxHouse | undefined;
	let surfaces: ReturnType<typeof readSurfaces> | undefined;
	let unedited: ReturnType<typeof readSurfaces> | undefined;
	const canonical = new Map<string, FinishOverride>();
	const converted = new Map<string, FinishOverride>();
	const fixed = new Map<string, FinishOverride>();
	const aggregates: FinishOverride[] = [];
	for (const finish of finishOverrides) {
		const id = localPartId(houseId, finish.ref.key);
		if (!id) continue;
		if (isHouseSurfaceId(id)) {
			canonical.set(finish.ref.key, finish);
			continue;
		}
		const wall = legacyWall.exec(id);
		const roof = !wall && legacyRoof.exec(id);
		const dress = !wall && !roof && legacyDress.exec(id);
		const match = wall || roof || dress;
		if (!match) continue;
		if (dress) aggregates.push(finish);
		if (!surfaces) {
			const result = resolve(placement);
			const baseline = placement.cellOverrides
				? resolve({ ...placement, cellOverrides: undefined })
				: result;
			house =
				result?.status === 'placed' ? result : baseline?.status === 'placed' ? baseline : undefined;
			surfaces = house ? readSurfaces(house) : new Map();
			unedited =
				baseline?.status === 'placed' && baseline !== house ? readSurfaces(baseline) : undefined;
		}
		let targets: string[];
		if (dress) {
			if (dress[1] !== house?.space.id) continue;
			const layer = dress[2] === 'canopy' ? 'canopies' : dress[2];
			targets = [surfaces, unedited].flatMap((source) =>
				source
					? [...source.values()].flatMap((parts) =>
							parts.filter((part) => part.layer === layer).map((part) => part.id)
						)
					: []
			);
		} else {
			targets = (house?.bodiesByCell.get(match[1]) ?? []).flatMap((body) =>
				canonicalParts(surfaces?.get(body) ?? unedited?.get(body) ?? [], Boolean(roof)).map(
					(part) => (wall ? `${part.id}/datum/${Number(wall[2])}` : part.id)
				)
			);
		}
		for (const target of targets) {
			const key = encodeKey([houseId, target]);
			const mapped = {
				...finish,
				ref: createWorldReference(finish.ref.world, 'house-part', key)
			};
			converted.set(key, mapped);
			if (!dress) fixed.set(key, mapped);
		}
	}
	for (const [key, finish] of canonical) {
		converted.set(key, finish);
		fixed.set(key, finish);
	}
	return {
		finishes: Array.from(converted.values()),
		inherited: aggregates.length ? [...aggregates, ...fixed.values()] : undefined
	};
}
