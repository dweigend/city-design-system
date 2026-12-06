import { defaults } from '../../../config/organic-growth';
import {
	crossProduct,
	displacement,
	distance,
	dotProduct,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSimplePolygon,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { SurfaceSample } from '../../domain/branching-growth';

export type ColonizationFace = Readonly<{
	id: string;
	body: string;
	kind: 'roof' | 'facade';
	outer: readonly Vec3[];
	holes?: readonly (readonly Vec3[])[];
	anchorSeeds: readonly Vec3[];
	light: number;
	moisture: number;
	exposure: number;
}>;

function readFaceChart(face: ColonizationFace) {
	const { outer, holes: voids = [] } = face;
	if (outer.length < 3) throw new RangeError('Colonization requires a planar face loop');
	const origin = outer[0];
	const normal = unitVector(readLoopAreaVector(outer));
	const u = unitVector(displacement(origin, outer[1]));
	const v = crossProduct(normal, u);
	const tolerance = Math.sqrt(Number.EPSILON);
	const flatten = (point: Vec3): Vec2 => {
		const relative = displacement(origin, point);
		if (Math.abs(dotProduct(relative, normal)) > tolerance)
			throw new RangeError('Non-planar face sample');
		return [dotProduct(relative, u), dotProduct(relative, v)];
	};
	const unflatten = ([x, y]: Vec2) => sum(origin, sum(scaled(u, x), scaled(v, y)));
	const outline = outer.map(flatten);
	const holes = voids.map((ring) => ring.map(flatten));
	if (!isSimplePolygon(outline, holes)) throw new RangeError('Invalid colonization face rings');
	return { outline, holes, unflatten, flatten };
}

function readSampleGrid(face: ColonizationFace, spacingM: number) {
	const chart = readFaceChart(face);
	const { outline } = chart;
	const x0 = Math.min(...outline.map(([x]) => x));
	const y0 = Math.min(...outline.map(([, y]) => y));
	const width = Math.ceil((Math.max(...outline.map(([x]) => x)) - x0) / spacingM);
	const height = Math.ceil((Math.max(...outline.map(([, y]) => y)) - y0) / spacingM);
	if (height * width > defaults.surfaceSampleLimit)
		throw new RangeError('Surface sampling limit exceeded');
	const grid = new Map<string, { id: string; xy: Vec2; x: number; y: number }>();
	const half = /* Exact arithmetic: sample at the cell centre. */ 0.5;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const xy: Vec2 = [x0 + (x + half) * spacingM, y0 + (y + half) * spacingM];
			if (
				!isPointInsideSimpleRing(xy, outline) ||
				chart.holes.some((ring) => isPointInsideSimpleRing(xy, ring))
			)
				continue;
			const id = encodeKey([face.id, String(x), String(y)]);
			grid.set(id, { id, xy, x, y });
		}
	}
	return { grid, chart };
}

const offsets = /* Exact arithmetic: four cardinal lattice neighbors. */ [
	[-1, 0],
	[1, 0],
	[0, -1],
	[0, 1]
] as const;

function crossesEdge(a: Vec2, b: Vec2, rings: readonly (readonly Vec2[])[]) {
	return rings.some((ring) =>
		ring.some((point, index) => isSegmentIntersection(a, b, point, ring[(index + 1) % ring.length]))
	);
}

export function readRoofOrFacade(face: ColonizationFace, spacingM: number) {
	const { grid, chart } = readSampleGrid(face, spacingM);
	const rings = [chart.outline, ...chart.holes];
	const samples = [...grid.values()].map(({ id, xy, x, y }): SurfaceSample => ({
		id,
		position: chart.unflatten(xy),
		light: face.light,
		moisture: face.moisture,
		exposure: face.exposure,
		neighborIds: offsets.flatMap(([dx, dy]) => {
			const target = grid.get(encodeKey([face.id, String(x + dx), String(y + dy)]));
			return target && !crossesEdge(xy, target.xy, rings) ? [target.id] : [];
		})
	}));
	const anchorIds = [
		...new Set(
			face.anchorSeeds.flatMap((position) => {
				const xy = chart.flatten(position);
				if (
					!isPointInsideSimpleRing(xy, chart.outline) ||
					chart.holes.some((hole) => isPointInsideSimpleRing(xy, hole))
				)
					throw new RangeError(`Anchor lies outside colonizable face ${face.id}`);
				const nearest = samples.reduce<SurfaceSample | undefined>(
					(best, sample) =>
						!best || distance(sample.position, position) < distance(best.position, position)
							? sample
							: best,
					undefined
				);
				return nearest ? [nearest.id] : [];
			})
		)
	];
	return { samples, anchorIds };
}

export function validateColonies(
	faces: readonly ColonizationFace[],
	budget: number,
	spacingM: number
) {
	if (
		!Number.isSafeInteger(budget) ||
		budget < 0 ||
		budget > defaults.organicBudgetMaximum ||
		!Number.isFinite(spacingM) ||
		spacingM <= 0
	)
		throw new RangeError('Invalid surface work budget or spacing');
	faces.forEach(validateFace);
	if (new Set(faces.map(({ id }) => id)).size !== faces.length)
		throw new RangeError('Duplicated colonization face address');
}

function validateFace(face: ColonizationFace) {
	if (
		typeof face?.id !== 'string' ||
		!face.id.trim() ||
		typeof face.body !== 'string' ||
		!face.body.trim()
	)
		throw new RangeError('Expected addressed colonization face and body');
	if (face.kind !== 'roof' && face.kind !== 'facade')
		throw new RangeError('Invalid colonization face kind');
	if (
		![face.light, face.moisture, face.exposure].every(
			(weight) => Number.isFinite(weight) && weight >= 0 && weight <= 1
		)
	)
		throw new RangeError('Invalid colonization environmental weight');
}
