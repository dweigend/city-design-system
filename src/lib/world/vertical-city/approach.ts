import { defaults } from '../../../config/vertical-city';
import { distance, interpolation, readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import type { PortFrame } from '../../core/object';
import type { CitySite } from '../city-site';
import type { EntranceApproach } from './occupancy';
import type { VerticalSolid } from './types';

export function terrainUpper(site: CitySite, footprint: readonly Vec2[]) {
	const center = readVertexMean(footprint);
	const radii = footprint.map((point) => distance(center, point));
	const sample = site.sampleGround(...center);
	return (
		Math.max(sample.height, sample.waterHeight ?? -Infinity) +
		Math.max(...radii) * defaults.terrainSlopeBoundRatio
	);
}

function dryPath(site: CitySite, a: Vec3, b: Vec3, mode: 'surface' | 'above' = 'surface') {
	const [x, y] = a;
	const dx = b[0] - x;
	const dy = b[1] - y;
	const lengthM = Math.hypot(dx, dy);
	if (lengthM <= defaults.toleranceM) return Math.abs(a[2] - b[2]) <= defaults.toleranceM;
	const widthM = defaults.coreStairWidthM;
	const rows = Math.ceil(lengthM / defaults.approachProbeM);
	const columns = Math.ceil(widthM / defaults.approachProbeM);
	const radius = Math.hypot(lengthM / rows, widthM / columns) / 2;
	const heightMargin = radius * defaults.terrainSlopeBoundRatio + Math.abs(a[2] - b[2]) / rows / 2;
	for (let i = 0; i < rows; i++) {
		const [px, py, z] = interpolation(a, b, (i + 1 / 2) / rows);
		for (let j = 0; j < columns; j++) {
			const side = ((j + 1 / 2) / columns - 1 / 2) * widthM;
			const sample = site.sampleGround(px - (side * dy) / lengthM, py + (side * dx) / lengthM);
			const gap = z - sample.height;
			if (
				sample.waterKind !== null ||
				sample.waterClearance <= radius ||
				gap < heightMargin - defaults.approachLiftM ||
				(mode === 'surface' && gap + heightMargin > defaults.approachLiftM)
			)
				return false;
		}
	}
	return true;
}

/** Surveys each entrance segment across the usable stair width, including terrain and bank margins. */
export function readEntranceApproach(
	site: CitySite,
	portal: Vec3,
	{ origin, normal }: PortFrame
): EntranceApproach | undefined {
	const [x, y, z] = origin;
	const rise = z - site.sampleGround(x, y).height;
	if (rise < -defaults.approachLiftM) return;
	const depth = Math.max(0, rise) * defaults.coreStairRunRatio + defaults.landingDepthM;
	const a = x + normal[0] * depth;
	const b = y + normal[1] * depth;
	const foot: Vec3 = [a, b, site.sampleGround(a, b).height];
	const actualRise = z - foot[2];
	if (actualRise < -defaults.approachLiftM || actualRise * defaults.coreStairRunRatio > depth)
		return;
	const px = portal[0] + normal[0] * defaults.landingDepthM;
	const py = portal[1] + normal[1] * defaults.landingDepthM;
	const approach: Vec3 = [px, py, site.sampleGround(px, py).height];
	if (
		!dryPath(site, portal, approach) ||
		!dryPath(site, approach, foot) ||
		!dryPath(site, foot, origin, 'above')
	)
		return;
	return {
		via: [approach, foot],
		...(actualRise > defaults.approachLiftM && { stair: [foot, origin] })
	};
}

export function approachVolume(from: Vec3, to: Vec3): VerticalSolid | undefined {
	const [x, y, z] = from;
	const [a, b, c] = to;
	const lengthM = Math.hypot(a - x, b - y);
	if (lengthM <= defaults.toleranceM) return;
	const radius = defaults.coreStairWidthM / 2;
	const dx = (-(b - y) / lengthM) * radius;
	const dy = ((a - x) / lengthM) * radius;
	const top = defaults.headroomM + Math.max(z, c);
	const rise = (c - z) / lengthM;
	return {
		id: 'entrance-approach',
		outline: [
			[x - dx, y - dy],
			[a - dx, b - dy],
			[a + dx, b + dy],
			[x + dx, y + dy]
		],
		bottom: Math.min(z, c),
		top,
		slope: {
			origin: [x, y],
			gradient: [((a - x) / lengthM) * rise, ((b - y) / lengthM) * rise],
			bottom: z,
			top: z + defaults.headroomM
		}
	};
}
