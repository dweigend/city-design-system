import { expect, test } from 'bun:test';
import {
	createTerrainSampler,
	readClearSegment,
	buildSubsurfaceUtility
} from '../../domain/subsurface';
import {
	buildAsset,
	groveLawnLiftM,
	readGrovePlan,
	readGroveRoots,
	type CityAssetHost
} from './index';
import { readLawnElevation, type LawnTriangle } from './grove-lawn';

const host = {
	kind: 'parcel',
	parcel: {
		id: 'district-grove',
		outline: [
			[0, 0],
			[24, 0],
			[24, 20],
			[0, 20]
		]
	},
	groundAt: () => 0
} as const satisfies CityAssetHost;

test.each([17, 35, 42])(
	'U12 the Blocks grove asset roots honor site depth and conduit exclusions at seed %i',
	(seed) => {
		const maxRootDepthM = 0.4;
		const uncapped = readGroveRoots(
			buildAsset('park/grove', host, { density: 4, height: 7 }, seed)
		);
		const shallow = buildAsset(
			'park/grove',
			{ ...host, rootSite: { maxRootDepthM } },
			{ density: 4, height: 7 },
			seed
		);
		const roots = readGroveRoots(shallow);
		expect(roots.length).toBeGreaterThan(0);
		expect(uncapped.flatMap(({ points }) => points).some(([, , z]) => z < -maxRootDepthM)).toBe(
			true
		);
		expect(
			roots.flatMap(({ points }) => points).every(([, , z]) => z >= -maxRootDepthM && z <= 0)
		).toBe(true);
		const [, , [x, y, z]] = roots[0].points;
		const pipe = buildSubsurfaceUtility(
			{
				address: 'garden-water',
				kind: 'tunnel',
				service: 'water',
				radiusM: 0.07,
				clearanceM: 0,
				start: [x - 0.15, y, z],
				end: [x + 0.15, y, z]
			},
			0,
			[]
		);
		const blocked = buildAsset(
			'park/grove',
			{ ...host, rootSite: { maxRootDepthM, obstacles: pipe.obstacles } },
			{ density: 4, height: 7 },
			seed
		);
		const adjusted = readGroveRoots(blocked);
		expect(adjusted.length).toBeGreaterThan(0);
		expect(adjusted).not.toEqual(roots);
		expect(
			adjusted.every(
				({ points: [a, b, c] }) =>
					readClearSegment(a, b, pipe.obstacles, 0) && readClearSegment(b, c, pipe.obstacles, 0)
			)
		).toBe(true);
		expect(blocked.parts).toEqual(shallow.parts);
	}
);

test('a trunk and its primary roots start at the same elevation on surveyed terraced ground', () => {
	const terrain = {
		mode: 'terrace',
		origin: [0, 0],
		datumZ: 1.2,
		grade: [0.06, 0]
	} as const;
	const sampling = createTerrainSampler(terrain);
	const params = { density: 4, height: 7 };
	const seed = 35;
	const trees = readGrovePlan(host.parcel, params, seed);
	const grove = buildAsset('park/grove', { ...host, rootSite: { terrain } }, params, seed);
	const lawn = grove.parts.find(({ slot }) => slot === 'lawn')?.shape;
	const trunk = grove.parts.find(({ slot }) => slot === 'trunk')?.shape;
	if (lawn?.kind !== 'mesh' || trunk?.kind !== 'mesh') throw new Error('Expected lawn and trunks');
	const lawnTriangles: LawnTriangle[] = [];
	for (let i = 0; i < lawn.indices.length; i += 3) {
		const vertex = (at: number) =>
			[lawn.positions[at * 3], lawn.positions[at * 3 + 1], lawn.positions[at * 3 + 2]] as const;
		lawnTriangles.push([
			vertex(lawn.indices[i]),
			vertex(lawn.indices[i + 1]),
			vertex(lawn.indices[i + 2])
		]);
	}
	const roots = readGroveRoots(grove).filter(({ parentId }) => parentId === null);
	expect(roots.length).toBeGreaterThan(0);
	const coordinatesPerTrunk = trunk.positions.length / trees.length;
	for (const {
		points: [[x, y, z]]
	} of roots) {
		const index = trees.findIndex(({ at }) => at[0] === x && at[1] === y);
		expect(index).toBeGreaterThanOrEqual(0);
		const lowerZ = trunk.positions[index * coordinatesPerTrunk + 2];
		const lawnTopZ = readLawnElevation(lawnTriangles, [x, y], NaN);
		expect(z).toBe(sampling.sampleTerrainHeight(x, y));
		expect(Math.abs(lowerZ - z)).toBeLessThan(1e-9);
		expect(Math.abs(lawnTopZ - groveLawnLiftM - z)).toBeLessThan(1e-6);
	}
});
