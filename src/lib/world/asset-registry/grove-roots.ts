import type { Vec2, Vec3 } from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';
import type { PlaceableObject } from '../../core/object';
import { encodeKey } from '../../core/ref';
import { branchSizeRangeM } from '../../domain/branching-growth';
import { Random } from '../../core/random';
import {
	createTerrainSampler,
	type SubsurfaceObstacle,
	type TerrainSampler,
	type TerrainSpec
} from '../../domain/subsurface';
import { readWorldVegetation } from '../organic-growth';
import { readLawnElevation, type LawnTriangle } from './grove-lawn';

type GroveTree = Readonly<{ at: Vec2; radius: number; height: number; pointed: boolean }>;
export type GroveRootSite = Readonly<{
	terrain?: TerrainSpec;
	obstacles?: readonly SubsurfaceObstacle[];
	maxRootDepthM?: number;
}>;

type Roots = Readonly<ReturnType<typeof readWorldVegetation>['roots']>;
const rootsByObject = new WeakMap<PlaceableObject, Roots>();

export function readGroveRoots(object: PlaceableObject): Roots {
	return rootsByObject.get(object) ?? [];
}

export function readSurveyTerrain(spec?: TerrainSpec): TerrainSampler | undefined {
	return spec ? createTerrainSampler(spec) : undefined;
}

export function readGroveTerrain(
	triangles: readonly LawnTriangle[],
	groundAt: (point: Vec2) => number,
	spec?: TerrainSpec
): TerrainSampler {
	if (spec) return createTerrainSampler(spec);
	const breaks = triangles.flatMap((triangle) =>
		triangle.map(([x, y], i) => {
			const [u, v] = triangle[(i + 1) % triangle.length];
			return ([px, py]: Vec2) => (u - x) * (py - y) - (v - y) * (px - x);
		})
	);
	return {
		sampleTerrainHeight: (x, y) => readLawnElevation(triangles, [x, y], groundAt([x, y])),
		readTerrainBreaks: () => breaks
	};
}

export function readGrovePlants(
	address: string,
	trees: readonly GroveTree[],
	terrain: TerrainSampler,
	seed: number,
	rootSite: GroveRootSite = {}
) {
	const random = Random.create({ seed });
	return trees.map(({ at, height }, index) => {
		const { origin, roots } = readWorldVegetation(
			{
				id: encodeKey([address, String(index)]),
				archetype: 'tree',
				size: Math.max(branchSizeRangeM[0], height),
				position: at,
				maxRootDepthM: rootSite.maxRootDepthM
			},
			terrain,
			rootSite.obstacles ?? [],
			random
		);
		return { origin, roots };
	});
}

export function attachGroveRoots(object: PlaceableObject, roots: Roots) {
	const detached = roots.map(({ points, ...line }) =>
		Object.freeze({
			...line,
			points: Object.freeze(points.map((point): Vec3 => Object.freeze([...point])))
		})
	);
	rootsByObject.set(object, Object.freeze(detached));
	return object;
}

/** A square cone or octahedron, with its bottom vertex at the top of the trunk. */
export function readGroveCrown(
	{ at: [x, y], radius: r, height, pointed }: GroveTree,
	base: number,
	trunk: number
): MeshShape {
	// Exact arithmetic: the octahedron's widest ring is halfway up the crown.
	const middle = pointed ? trunk : (trunk + base + height) / 2;
	return {
		kind: 'mesh',
		positions: [
			x + r,
			y,
			middle,
			x,
			y + r,
			middle,
			x - r,
			y,
			middle,
			x,
			y - r,
			middle,
			x,
			y,
			base + height,
			x,
			y,
			trunk
		],
		// Exact arithmetic: four outward faces per apex, indices refer to the vertices above.
		indices: /* Exact arithmetic: square bipyramid topology. */ [
			0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 1, 0, 5, 2, 1, 5, 3, 2, 5, 0, 3, 5
		]
	};
}
