import {
	createValleyWaterIndex,
	valleyBankLimit,
	type DrainageLake,
	type Reach,
	type Valley
} from '../../domain/valley';

export type TerrainSample = ReturnType<Valley['sampleTerrain']>;
type ChannelBank = NonNullable<ReturnType<ReturnType<typeof createValleyWaterIndex>['channel']>>;

export function readChannelSurface(channel: ChannelBank, original: TerrainSample): TerrainSample {
	const height =
		channel.kind === original.waterKind
			? Math.min(original.height, channel.water)
			: channel.water - channel.depth;
	return {
		height,
		water: channel.water,
		bank: channel.bank,
		waterKind: channel.kind,
		lakeId: null
	};
}

function readLakeBank(
	index: ReturnType<typeof createValleyWaterIndex>,
	x: number,
	y: number,
	lake: DrainageLake,
	fallback: number
) {
	return index.shore(x, y, lake)?.bank ?? fallback;
}

export function createWaterReader(reaches: readonly Reach[], lakes: readonly DrainageLake[]) {
	const index = createValleyWaterIndex(reaches, lakes);
	const lakesById = new Map(lakes.map((lake) => [lake.id, lake]));
	return (x: number, y: number, original: TerrainSample, oxbow?: DrainageLake) => {
		const inherited = original.lakeId === null ? undefined : lakesById.get(original.lakeId);
		if (inherited)
			return {
				kind: 'inherited' as const,
				bank: readLakeBank(index, x, y, inherited, original.bank)
			};
		const channel = index.channel(x, y);
		if (channel && channel.bank < 0 && (channel.kind === 'river' || !oxbow))
			return { kind: 'channel' as const, channel, bank: channel.bank };
		if (oxbow)
			return {
				kind: 'oxbow' as const,
				lake: oxbow,
				bank: readLakeBank(index, x, y, oxbow, -valleyBankLimit)
			};
		const shore = index.shore(x, y, undefined);
		const bank = Math.min(
			channel ? channel.bank : valleyBankLimit,
			shore ? shore.bank : valleyBankLimit
		);
		return { kind: 'dry' as const, bank };
	};
}

export function blendAnchor(
	anchor: TerrainSample,
	evolved: TerrainSample,
	share: number
): TerrainSample {
	const height = anchor.height + (evolved.height - anchor.height) * share;
	const water = anchor.water + (evolved.water - anchor.water) * share;
	const bank = anchor.bank + (evolved.bank - anchor.bank) * share;
	if (bank >= 0)
		return { height, water: Math.min(water, height), bank, waterKind: null, lakeId: null };
	const wet = anchor.waterKind === null ? evolved : anchor;
	return { ...wet, height: Math.min(height, water), water, bank };
}
