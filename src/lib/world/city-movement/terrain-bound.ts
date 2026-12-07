import { defaults } from '../../../config/city-movement';
import { distance, type Vec2 } from '../../core/geometry';
import { readTerrainBoundClearance } from '../../domain/subsurface';
import type { StraightLevelRailSurvey } from '../../domain/transit-line';
import type { CitySite, CityTerrainSampler } from '../city-site';

export type TerrainSurfaceBound = StraightLevelRailSurvey['readSpanUpperM'];
type Ground = ReturnType<CityTerrainSampler>;
type SiteSurface = Pick<CitySite, 'sampleGround' | 'readSurfaceUpperM' | 'valley'>;

function dryClearance(sample: Ground) {
	// City terrain uses positive infinity on dry ground to mean there is no nearby water.
	return sample.waterKind === null && sample.waterClearance === Infinity
		? Number.MAX_VALUE
		: sample.waterClearance;
}

function surfaceHeight(sample: Ground, dryClearanceM: number, x: number, y: number) {
	if (
		!Number.isFinite(sample.height) ||
		!Number.isFinite(dryClearanceM) ||
		(sample.waterKind !== null && !Number.isFinite(sample.waterHeight))
	)
		throw new RangeError(`Expected finite rail terrain at (${x}, ${y})`);
	return sample.waterKind === null ? sample.height : Math.max(sample.height, sample.waterHeight);
}

export function readRailGround(site: Pick<CitySite, 'sampleGround'>, x: number, y: number) {
	const sample = site.sampleGround(x, y);
	const dryClearanceM = dryClearance(sample);
	return { heightM: surfaceHeight(sample, dryClearanceM, x, y), dryClearanceM };
}

const seated = /* Exact arithmetic: the bridge envelope already includes its clearance. */ 0;
const centerlineHalfWidthM = /* Exact arithmetic: centerline-only bound. */ 0;

function valleyUpper(height: number, radius: number) {
	return (
		height +
		radius * defaults.railTerrainSlopeBoundRatio +
		/* Exact arithmetic: one unit of valley surface rounding. */ 0.001
	);
}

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
	return valleyUpper(upper, radius);
}

export function readSurfaceBound(site: SiteSurface): TerrainSurfaceBound | undefined {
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

function dryBox(bank: number, dx: number, dy: number) {
	const extent = Math.max(Math.abs(dx), Math.abs(dy));
	// The larger half-extent and twice that extent bracket the corner distance.
	return (
		bank > extent &&
		(bank > extent * 2 || bank > Math.hypot(dx, dy, /* Exact arithmetic: ground-plane offset. */ 0))
	);
}

function valleyCellClears(height: number, size: number, halfWidth: number, clearance: number) {
	// The valley margin increases with probe radius. These bounds decide cases away from equality.
	const halfRun = size / 2;
	if (valleyUpper(height, size) <= clearance) return true;
	if (valleyUpper(height, halfRun) > clearance) return false;
	const upper = valleyUpper(height, Math.hypot(halfRun, halfWidth));
	if (!Number.isFinite(upper)) throw new RangeError('Expected a finite terrain span bound');
	return readTerrainBoundClearance('above', clearance, upper, seated);
}

function valleyPatchFits(
	sampleGround: CityTerrainSampler,
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
	width: number,
	depth: number,
	dryM: number,
	wetM: number
) {
	const alongX = width >= depth;
	const half = Math.min(width, depth) / 2;
	const size = Math.max(width, depth);
	const x = (minX + maxX) / 2;
	const y = (minY + maxY) / 2;
	// Match the generic strip's start + half-span probe arithmetic exactly.
	const probeX = alongX ? minX + width / 2 : x;
	const probeY = alongX ? y : minY + depth / 2;
	const sharesCenter = probeX === x && probeY === y;
	const probe = sharesCenter ? sampleGround(x, y) : sampleGround(probeX, probeY);
	const height = surfaceHeight(probe, dryClearance(probe), probeX, probeY);
	const wetFits = valleyCellClears(height, size, half, wetM);
	if (wetM === dryM) return wetFits;
	const dryFits = valleyCellClears(height, size, half, dryM);
	if (wetFits === dryFits) return wetFits;
	const center = sharesCenter ? probe : sampleGround(x, y);
	return dryBox(center.waterClearance, maxX - x, maxY - y) ? dryFits : wetFits;
}

/** Evaluates the swept strip and reads bank clearance only when the dry and wet limits
 * would give different results. A one-cell valley strip can reuse its center probe. */
export function createBridgePatchCheck(site: SiteSurface) {
	const readBound = readSurfaceBound(site);
	if (!readBound) return undefined;
	const valley = site.valley !== null && !site.readSurfaceUpperM;
	const { sampleGround } = site;
	return (minX: number, minY: number, maxX: number, maxY: number, dryM: number, wetM: number) => {
		const width = maxX - minX;
		const depth = maxY - minY;
		if (valley && Math.max(width, depth) <= defaults.groundTraceStepM)
			return valleyPatchFits(sampleGround, minX, minY, maxX, maxY, width, depth, dryM, wetM);
		const alongX = width >= depth;
		const half = Math.min(width, depth) / 2;
		const x = (minX + maxX) / 2;
		const y = (minY + maxY) / 2;
		const isDry = dryBox(sampleGround(x, y).waterClearance, maxX - x, maxY - y);
		const upper = readBound(alongX ? [minX, y] : [x, minY], alongX ? [maxX, y] : [x, maxY], half);
		return readTerrainBoundClearance('above', isDry ? dryM : wetM, upper, seated);
	};
}

export type BridgePatchCheck = NonNullable<ReturnType<typeof createBridgePatchCheck>>;
