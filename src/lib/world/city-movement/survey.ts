import { defaults } from '../../../config/city-movement';
import { distance, type Vec2 } from '../../core/geometry';
import { cityWindow, type CityGrid, type CitySite } from '../city-site';
import { readRailGround, type CityRailOptions } from './rail';

export function readCityCrossingHeads(layout: CityGrid): readonly string[] {
	return layout.selectedCrossings[0]?.heads.map(({ nodeId }) => nodeId) ?? [];
}

export function createCityRailSurvey(
	site: CitySite,
	layout: CityGrid,
	heads: readonly string[]
): CityRailOptions {
	const head = layout.grid.vertices.find(({ id }) => id === heads[0]);
	const center: Vec2 = head ? [head.position[0], head.position[1]] : site.origin;
	const { bearing } = site.frame;
	const half =
		defaults.railCatchmentSpacingM / /* Exact arithmetic: half the catchment spacing. */ 2;
	const surface = ([x, y]: Vec2) => readRailGround(site, x, y).heightM;
	return {
		center,
		catchments: [
			{
				id: 'upstream',
				center: [center[0] - Math.cos(bearing) * half, center[1] - Math.sin(bearing) * half]
			},
			{
				id: 'downstream',
				center: [center[0] + Math.cos(bearing) * half, center[1] + Math.sin(bearing) * half]
			}
		],
		// The survey covers terrain and water with a configured grade envelope.
		readSpanUpperM(a, b) {
			const midpoint: Vec2 = [
				(a[0] + b[0]) / /* Exact arithmetic: midpoint. */ 2,
				(a[1] + b[1]) / /* Exact arithmetic: midpoint. */ 2
			];
			const nearestProbeM =
				Math.hypot(b[0] - a[0], b[1] - a[1]) /
				/* Exact arithmetic: three equally spaced probes. */ 4;
			return (
				Math.max(surface(a), surface(b), surface(midpoint)) +
				nearestProbeM * defaults.railTerrainSlopeBoundRatio
			);
		}
	};
}

const centerlineHalfWidthM = /* Exact arithmetic: centerline-only bound. */ 0;

function valleyBound(site: CitySite, a: Vec2, b: Vec2, halfWidthM: number) {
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
	return upper + radius * defaults.railTerrainSlopeBoundRatio;
}

function localTerrainBound(site: CitySite): CityRailOptions['readSpanUpperM'] {
	const alternateBound = site.readSurfaceUpperM;
	if (!alternateBound && site.valley === null)
		throw new TypeError('Local rail requires a conservative surface bound for alternate terrain');
	return (a, b, halfWidthM = centerlineHalfWidthM) => {
		const upper = alternateBound
			? alternateBound(a, b, halfWidthM)
			: valleyBound(site, a, b, halfWidthM);
		if (!Number.isFinite(upper)) throw new RangeError('Expected a finite terrain span bound');
		return upper;
	};
}

export function createLocalCityRailSurvey(site: CitySite, layout: CityGrid): CityRailOptions {
	const { origin } = cityWindow(site, layout.grid);
	return {
		local: true,
		center: origin,
		catchments: [{ id: 'city', center: origin }],
		readSpanUpperM: localTerrainBound(site)
	};
}
