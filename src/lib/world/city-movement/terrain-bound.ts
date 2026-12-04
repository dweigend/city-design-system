import { defaults } from '../../../config/city-movement';
import { distance, type Vec2 } from '../../core/geometry';
import type { StraightLevelRailSurvey } from '../../domain/transit-line';
import type { CitySite } from '../city-site';

export type TerrainSurfaceBound = StraightLevelRailSurvey['readSpanUpperM'];

export function readRailGround(site: Pick<CitySite, 'sampleGround'>, x: number, y: number) {
	const sample = site.sampleGround(x, y);
	// City terrain uses positive infinity on dry ground to mean there is no nearby water.
	const dryClearanceM =
		sample.waterKind === null && sample.waterClearance === Infinity
			? Number.MAX_VALUE
			: sample.waterClearance;
	if (
		!Number.isFinite(sample.height) ||
		!Number.isFinite(dryClearanceM) ||
		(sample.waterKind !== null && !Number.isFinite(sample.waterHeight))
	)
		throw new RangeError(`Expected finite rail terrain at (${x}, ${y})`);
	return {
		heightM:
			sample.waterKind === null ? sample.height : Math.max(sample.height, sample.waterHeight),
		dryClearanceM
	};
}

const centerlineHalfWidthM = /* Exact arithmetic: centerline-only bound. */ 0;

function valleyBound(site: Pick<CitySite, 'sampleGround'>, a: Vec2, b: Vec2, halfWidthM: number) {
	const length = distance(a, b);
	const step = defaults.groundTraceStepM;
	const rows = Math.max(1, Math.ceil(length / step));
	const columns = Math.max(1, Math.ceil((2 * halfWidthM) / step));
	const radius = Math.hypot(length / rows / 2, halfWidthM / columns);
	const nx = length ? -(b[1] - a[1]) / length : 0;
	const ny = length ? (b[0] - a[0]) / length : 0;
	let upper = -Infinity;
	for (let i = 0; i < rows; i++) {
		const t = (i + 0.5) / rows;
		const x = a[0] + (b[0] - a[0]) * t;
		const y = a[1] + (b[1] - a[1]) * t;
		for (let j = 0; j < columns; j++) {
			const offset = halfWidthM * ((2 * (j + 0.5)) / columns - 1);
			upper = Math.max(upper, readRailGround(site, x + nx * offset, y + ny * offset).heightM);
		}
	}
	return (
		upper +
		radius * defaults.railTerrainSlopeBoundRatio +
		/* Exact arithmetic: one unit of valley surface rounding. */ 0.001
	);
}

export function readSurfaceBound(
	site: Pick<CitySite, 'sampleGround' | 'readSurfaceUpperM' | 'valley'>
): TerrainSurfaceBound | undefined {
	const alternateBound = site.readSurfaceUpperM;
	if (!alternateBound && site.valley === null) return undefined;
	return (a, b, halfWidthM = centerlineHalfWidthM) => {
		const upper = alternateBound
			? alternateBound(a, b, halfWidthM)
			: valleyBound(site, a, b, halfWidthM);
		if (!Number.isFinite(upper)) throw new RangeError('Expected a finite terrain span bound');
		return upper;
	};
}
