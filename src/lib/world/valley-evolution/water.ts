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

export function createWaterReader(reaches: readonly Reach[], lakes: readonly DrainageLake[]) {
	const index = createValleyWaterIndex(reaches, lakes);
	const lakesById = new Map(lakes.map((lake) => [lake.id, lake]));
	return (x: number, y: number, original: TerrainSample, oxbow?: DrainageLake) => {
		const inherited = original.lakeId === null ? undefined : lakesById.get(original.lakeId);
		if (inherited)
			return {
				kind: 'inherited' as const,
				bank: index.shore(x, y, inherited)?.bank ?? original.bank
			};
		const channel = index.channel(x, y);
		if (channel && channel.bank < 0)
			return { kind: 'channel' as const, channel, bank: channel.bank };
		const shore = index.shore(x, y, oxbow);
		const bank = Math.min(
			channel ? channel.bank : valleyBankLimit,
			shore ? shore.bank : valleyBankLimit
		);
		if (oxbow) return { kind: 'oxbow' as const, lake: oxbow, bank };
		return { kind: 'dry' as const, bank };
	};
}
