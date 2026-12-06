import { defaults } from '../../../config/subsurface';
import { isFiniteVector, type Vec2 } from '../../core/geometry';

const levelGrade: Vec2 = /* Exact arithmetic: no gradient on either axis. */ [0, 0];

export const terrainModes = ['flat', 'slope', 'terrace'] as const;

export type TerrainMode = (typeof terrainModes)[number];
export type TerrainSpec = Readonly<{
	mode: TerrainMode;
	origin: Vec2;
	datumZ: number;
	grade?: Vec2;
	terraceRiseM?: number;
	terraceRampFraction?: number;
	/** Piecewise linear elevation offsets along one axis from the terrain origin. */
	crossSection?: Readonly<{ axis: 'x' | 'y'; knots: readonly Vec2[] }>;
}>;

export function createTerrainSampler(spec: TerrainSpec) {
	const { mode, origin, datumZ, grade = levelGrade } = spec;
	const rise = spec.terraceRiseM ?? defaults.terraceRiseM;
	const ramp = spec.terraceRampFraction ?? defaults.terraceRampFraction;
	validateTerrain(spec, grade, rise, ramp);
	const gradient = (x: number, y: number) =>
		(x - origin[0]) * grade[0] + (y - origin[1]) * grade[1];
	const profile = readCrossSection(spec);
	const tread = 1 - ramp;
	const terrace = (height: number) => {
		const step = Math.floor(height / rise);
		const phase = height / rise - step;
		return (step + Math.max(0, (phase - tread) / ramp)) * rise;
	};
	return Object.freeze({
		sampleTerrainHeight(x: number, y: number) {
			if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Invalid terrain point');
			const height = mode === 'flat' ? 0 : gradient(x, y);
			return datumZ + (mode === 'terrace' ? terrace(height) : height) + profile.sample(x, y);
		},
		readTerrainBreaks(points: readonly Vec2[]) {
			if (mode !== 'terrace' || tread === 0) return profile.breaks;
			const heights = points.map(([x, y]) => gradient(x, y));
			const lo = Math.min(...heights);
			const hi = Math.max(...heights);
			const first = Math.floor(lo / rise);
			const last = Math.floor(hi / rise);
			if (
				![first, last].every(Number.isSafeInteger) ||
				last - first > defaults.terrainSectionStepLimit
			)
				throw new RangeError('Terrain profile exceeds the section sampling budget');
			const breaks: number[] = [];
			for (let step = first; step <= last; step++) {
				for (const h of [step * rise, (step + tread) * rise]) {
					if (h > lo && h < hi) breaks.push(h);
				}
			}
			return [
				...profile.breaks,
				...breaks.map(
					(height) =>
						([x, y]: Vec2) =>
							gradient(x, y) - height
				)
			];
		}
	});
}

function readCrossSection({ crossSection, origin }: TerrainSpec) {
	if (!crossSection)
		return { breaks: [], sample: () => /* Exact arithmetic: no elevation offset. */ 0 };
	const { axis } = crossSection;
	const knots: readonly Vec2[] = crossSection.knots;
	if (
		(axis !== 'x' && axis !== 'y') ||
		!Array.isArray(crossSection.knots) ||
		!knots.length ||
		knots.length > defaults.terrainSectionStepLimit ||
		!knots.every(
			(point, index) => isFiniteVector(point, 2) && (index === 0 || point[0] > knots[index - 1][0])
		)
	)
		throw new RangeError('Expected ordered terrain profile knots');
	const coordinate = axis === 'x' ? 0 : 1;
	function sample(x: number, y: number) {
		const value = [x, y][coordinate] - origin[coordinate];
		const index = knots.findIndex(([end]) => value <= end);
		if (index < 0) return knots[knots.length - 1][1];
		if (index === 0) return knots[0][1];
		const [a, z] = knots[index - 1];
		const [b, w] = knots[index];
		return z + ((w - z) * (value - a)) / (b - a);
	}
	const breaks = knots.map(
		([at]) =>
			(point: Vec2) =>
				point[coordinate] - origin[coordinate] - at
	);
	return { breaks, sample };
}

function validateTerrain(spec: TerrainSpec, grade: Vec2, rise: number, ramp: number) {
	if (
		!terrainModes.includes(spec.mode) ||
		!isFiniteVector(spec.origin, 2) ||
		!Number.isFinite(spec.datumZ) ||
		!isFiniteVector(grade, 2)
	)
		throw new RangeError('Invalid terrain specification');
	if (!Number.isFinite(rise) || rise <= 0 || !Number.isFinite(ramp) || ramp <= 0 || ramp > 1)
		throw new RangeError('Invalid terrace rise or ramp fraction');
}

export type TerrainSampler = ReturnType<typeof createTerrainSampler>;
