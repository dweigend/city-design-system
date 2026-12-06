import { defaults } from '../../../config/organic-growth';
import {
	displacement,
	distance,
	isFiniteVector,
	scaled,
	sum,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import type { Part } from '../../core/object';
import type { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';
import {
	buildBranchGraph,
	readBranchRadii,
	readSubsurfaceLines,
	validateBranchSpec,
	type Branch,
	type BranchGraph,
	type BranchSpec
} from '../../domain/branching-growth';
import {
	createTerrainSampler,
	readGroundClearance,
	readTerrainSpanClearance,
	readClearSegment,
	type SubsurfaceObstacle,
	type TerrainSampler,
	type TerrainSpec
} from '../../domain/subsurface';

export type VegetationSpec = BranchSpec &
	Readonly<{
		position: Vec2;
		clearanceM?: number;
		maxRootDepthM?: number;
	}>;
const gradeOffset = /* Exact arithmetic: the root centerline may touch grade at its origin. */ 0;

type RootSite = Readonly<{
	terrain: TerrainSampler;
	obstacles: readonly SubsurfaceObstacle[];
	clearance: number;
	maxRootDepthM: number;
}>;

export function validateVegetationSpec(spec: VegetationSpec) {
	validateBranchSpec(spec);
	if (!isFiniteVector(spec.position, 2)) throw new RangeError('Expected finite plant position');
	const { clearanceM = defaults.rootClearanceM, maxRootDepthM = defaults.rootBandDepthM } = spec;
	if (!Number.isFinite(clearanceM) || clearanceM < 0)
		throw new RangeError('Invalid root clearance');
	if (!Number.isFinite(maxRootDepthM) || maxRootDepthM <= 0)
		throw new RangeError('Invalid root band depth');
}

function withinRootBand(a: Vec3, b: Vec3, { terrain, maxRootDepthM }: RootSite) {
	return (
		distance(a, b) > 0 &&
		readGroundClearance(terrain, a, b, gradeOffset) &&
		readTerrainSpanClearance(terrain, a, b, 'above', -maxRootDepthM)
	);
}

function clampRootDepth([x, y, z]: Vec3, { terrain, maxRootDepthM }: RootSite): Vec3 {
	const grade = terrain.sampleTerrainHeight(x, y);
	return [x, y, Math.max(grade - maxRootDepthM, z)];
}

function rotate([x, y, z]: Vec3, yaw: number): Vec3 {
	const sin = Math.sin(yaw);
	const cos = Math.cos(yaw);
	return [x * cos - y * sin, x * sin + y * cos, z];
}

function readRootTurn(
	points: Branch['points'],
	base: Vec3,
	site: RootSite,
	radius: number
): Branch['points'] | undefined {
	for (const length of defaults.rootRetriesScale) {
		for (const rotation of defaults.rootDeflectionsRad) {
			const [, mid, tip] = points.map((point) =>
				clampRootDepth(
					sum(base, scaled(rotate(displacement(points[0], point), rotation), length)),
					site
				)
			);
			if (!withinRootBand(base, mid, site) || !withinRootBand(mid, tip, site)) continue;
			if (
				readClearSegment(base, mid, site.obstacles, radius + site.clearance) &&
				readClearSegment(mid, tip, site.obstacles, radius + site.clearance)
			)
				return [base, mid, tip];
		}
	}
}

function mapPlant(graph: BranchGraph, origin: Vec3, site: RootSite) {
	const sized = readBranchRadii(graph.branches);
	const branches = new Map<string, Branch>();
	for (const branch of graph.branches) {
		const parent = branch.parentId === null ? undefined : branches.get(branch.parentId);
		if (branch.parentId !== null && !parent) continue;
		const radius = sized.get(branch.id) ?? branch.radius;
		const [start, middle, end] = branch.points.map((point) => sum(point, origin));
		const base = parent?.points[2] ?? start;
		const points =
			branch.role === 'root'
				? readRootTurn(branch.points, base, site, radius)
				: ([base, middle, end] as const);
		if (points) branches.set(branch.id, { ...branch, radius, points });
	}
	const kept = [...branches.values()];
	const radii = readBranchRadii(graph.branches.filter(({ id }) => branches.has(id)));
	return {
		...graph,
		branches: kept.map((branch) => ({ ...branch, radius: radii.get(branch.id) ?? branch.radius }))
	};
}

export function readWorldVegetation(
	spec: VegetationSpec,
	terrainSpec: TerrainSpec | TerrainSampler,
	obstacles: readonly SubsurfaceObstacle[],
	random: Random
) {
	validateVegetationSpec(spec);
	const terrain =
		'sampleTerrainHeight' in terrainSpec ? terrainSpec : createTerrainSampler(terrainSpec);
	const [x, y] = spec.position;
	const origin: Vec3 = [x, y, terrain.sampleTerrainHeight(x, y)];
	const clearance = spec.clearanceM ?? defaults.rootClearanceM;
	const maxRootDepthM = spec.maxRootDepthM ?? defaults.rootBandDepthM;
	const local = buildBranchGraph(spec, random.derive(encodeKey(['vegetation', spec.id])));
	const graph = mapPlant(local, origin, { terrain, obstacles, clearance, maxRootDepthM });

	const roots = readSubsurfaceLines(graph).map(({ branchId, parentId, points }) => ({
		branchId: encodeKey([spec.id, branchId]),
		parentId: parentId === null ? null : encodeKey([spec.id, parentId]),
		points
	}));
	return { origin, graph, roots, clearance };
}

export function buildWorldVegetation(
	spec: VegetationSpec,
	terrain: TerrainSpec | TerrainSampler,
	obstacles: readonly SubsurfaceObstacle[],
	random: Random
) {
	const plant = readWorldVegetation(spec, terrain, obstacles, random);
	const parts: Part[] = plant.graph.branches.map(({ id, role, points, radius }) => ({
		id: encodeKey([spec.id, id]),
		slot: role === 'root' ? 'root' : 'module',
		shape: createSweptTube(points, { radius, radialSegments: defaults.rootSectionSides }).body
	}));
	return { ...plant, parts };
}
