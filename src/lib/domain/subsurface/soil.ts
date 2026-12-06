import { defaults } from '../../../config/subsurface';
import type { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';

export const soilKinds = [
	'humus',
	'cultural',
	'clay-silt',
	'sand-gravel',
	'limestone-sandstone',
	'bedrock'
] as const;

export type SoilKind = (typeof soilKinds)[number];
export type SoilStratum = Readonly<{
	kind: SoilKind;
	slot: 'stratum-upper' | 'stratum-lower';
	topZ: number;
	bottomZ: number;
	bearingKpa: number;
	permeabilityMPerS: number;
}>;
export type SoilColumn = Readonly<{
	address: string;
	groundZ: number;
	groundwaterZ: number;
	strata: readonly SoilStratum[];
}>;

export function buildSoilColumn(
	address: string,
	groundZ: number,
	random: Random,
	groundwaterZ?: number
): SoilColumn {
	if (!address.trim() || !Number.isFinite(groundZ))
		throw new RangeError('Soil column requires an address and finite ground elevation');
	const [min, max] = defaults.groundwaterDepthM;
	const water =
		groundwaterZ ?? groundZ - random.derive(encodeKey([address, 'water'])).number({ min, max });
	if (!Number.isFinite(water)) throw new RangeError('Invalid groundwater elevation');
	let topZ = groundZ;
	const strata = soilKinds.map((kind, index): SoilStratum => {
		const [min, max] = defaults.soilThicknessVariation;
		const ratio = random.derive(encodeKey([address, kind])).number({ min, max });
		const thicknessM = (defaults.soilThicknessM[index] ?? 0) * ratio;
		const bottomZ = kind === 'bedrock' ? groundZ - defaults.surveyDepthM : topZ - thicknessM;
		const slot = upperKinds.has(kind) ? 'stratum-upper' : 'stratum-lower';
		const layer: SoilStratum = {
			kind,
			slot,
			topZ,
			bottomZ,
			bearingKpa: defaults.soilBearingKpa[index],
			permeabilityMPerS: defaults.soilPermeabilityMPerS[index]
		};
		topZ = bottomZ;
		return layer;
	});
	return { address, groundZ, groundwaterZ: water, strata };
}

const upperKinds = new Set<SoilKind>(['humus', 'cultural', 'clay-silt']);

export function readSoilStratum(column: SoilColumn, z: number) {
	return column.strata.find(
		({ kind, topZ, bottomZ }) => z <= topZ && (z > bottomZ || (kind === 'bedrock' && z === bottomZ))
	);
}

export function readBearingStratum(
	column: SoilColumn,
	startZ: number,
	pressureKpa: number,
	socketM: number = defaults.pileSocketM
) {
	return column.strata.find(
		(layer) =>
			(layer.kind === 'limestone-sandstone' || layer.kind === 'bedrock') &&
			layer.bearingKpa >= pressureKpa &&
			Math.min(startZ, layer.topZ) - socketM >= layer.bottomZ
	);
}
