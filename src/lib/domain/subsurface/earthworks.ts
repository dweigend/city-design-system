import { defaults } from '../../../config/subsurface';
import { type Bounds3, type Vec2 } from '../../core/geometry';
import { validateSubsurfaceBounds } from './clearance';
import { readPileProfile } from './contact-ring';
import { readFootprint } from './obstacle-shapes';
import { readBearingStratum, readSoilStratum, type SoilColumn } from './soil';

export type FootingSpec = Readonly<{
	address: string;
	contact: Bounds3;
	footprint?: readonly Vec2[];
	loadKn: number;
	terrainReliefM: number;
}>;

export function buildBearingFoundation(column: SoilColumn, spec: FootingSpec) {
	const { address, contact, loadKn, terrainReliefM } = spec;
	validateSubsurfaceBounds(contact);
	if (![loadKn, terrainReliefM].every((n) => Number.isFinite(n) && n >= 0))
		throw new RangeError('Invalid footing load or terrain relief');
	const [, , z] = contact.min;
	const shape = readFootprint(contact, spec.footprint);
	const { area, ring } = shape;
	const pressureKpa = loadKn / area;
	const soil = readSoilStratum(column, z);
	const wet = z <= column.groundwaterZ;
	const allowableKpa = (soil?.bearingKpa ?? 0) * (wet ? defaults.wetBearingFactor : 1);
	if (soil && pressureKpa <= allowableKpa && terrainReliefM <= defaults.exposedFootingReliefM)
		return {
			address,
			kind: 'shallow' as const,
			bearingStratum: soil.kind,
			pressureKpa,
			depthM: column.groundZ - z,
			bounds: contact,
			footprint: spec.footprint && ring
		};
	return buildPile(column, spec, shape);
}

function buildPile(
	column: SoilColumn,
	{ address, contact, footprint, loadKn }: FootingSpec,
	{ ring, centroid }: ReturnType<typeof readFootprint>
) {
	const {
		min: [x, y, z],
		max: [maxX, maxY]
	} = contact;
	const nominalPileWidth = Math.min(maxX - x, maxY - y) * defaults.pileWidthFraction;
	const { center, width: pileWidth } = footprint
		? readPileProfile(ring, centroid, nominalPileWidth)
		: { center: centroid, width: nominalPileWidth };
	const pilePressure = loadKn / (pileWidth * pileWidth);
	const bearing = readBearingStratum(column, z, pilePressure);
	if (!bearing) throw new RangeError(`No competent bearing stratum for ${address}`);
	const toeZ = Math.min(z, bearing.topZ) - defaults.pileSocketM;
	const x0 = center[0] - pileWidth / 2;
	const y0 = center[1] - pileWidth / 2;
	return {
		address,
		kind: 'pile' as const,
		bearingStratum: bearing.kind,
		pressureKpa: pilePressure,
		depthM: column.groundZ - toeZ,
		bounds: { min: [x0, y0, toeZ], max: [x0 + pileWidth, y0 + pileWidth, z] } satisfies Bounds3,
		footprint: undefined
	};
}

export type BasementSpec = Readonly<{
	address: string;
	bounds: Bounds3;
	footprint?: readonly Vec2[];
}>;

export function buildBasementExcavation(
	column: SoilColumn,
	spec: BasementSpec,
	datumZ = column.groundZ
) {
	validateSubsurfaceBounds(spec.bounds);
	const {
		min: [, , bottom],
		max: [, , top]
	} = spec.bounds;
	const lowest = column.strata.at(-1)?.bottomZ ?? column.groundZ;
	if (top > Math.min(datumZ, column.groundZ) || bottom < lowest)
		throw new RangeError(`Basement ${spec.address} lies outside the surveyed soil below datum`);
	const { area, ring } = readFootprint(spec.bounds, spec.footprint);
	const excavation = column.strata.flatMap(({ kind, topZ, bottomZ }) => {
		const depth = Math.min(top, topZ) - Math.max(bottom, bottomZ);
		return depth > 0 ? [{ stratum: kind, volumeM3: area * depth }] : [];
	});
	const wet = bottom <= column.groundwaterZ;
	return {
		...spec,
		footprint: spec.footprint && ring,
		excavation,
		waterproofing: wet ? ('required' as const) : ('dry' as const),
		drainage: wet ? ('required' as const) : ('gravity' as const)
	};
}
