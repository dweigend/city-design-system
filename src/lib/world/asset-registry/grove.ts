import { defaults } from '../../../config/grove';
import {
	bounds,
	distance,
	measurePointSegmentDistance,
	measurePolygon,
	size,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { mesh, createMeshObject } from '../../core/mesh';
import { defineParams } from '../../core/params';
import { createPolygonIndex } from '../../core/polygon-index';
import { Random } from '../../core/random';
import type { AssetEntry } from '../../core/asset-registry';
import type { CityAssetHost } from './hosts';
import { buildGroveLawn, validateGrovePlan } from './grove-lawn';
import {
	attachGroveRoots,
	readGroveCrown,
	readGrovePlants,
	readGroveTerrain,
	readSurveyTerrain
} from './grove-roots';
export { readGroveRoots } from './grove-roots';

export const { groveLawnLiftM } = defaults;

const [minDensity, maxDensity, density, densityStep] = defaults.groveDensityBand;
const [minHeight, maxHeight, height, heightStep] = defaults.groveHeightBandM;
const params = defineParams({
	density: {
		label: 'Density',
		unit: 'trees / 1000 m²',
		min: minDensity,
		max: maxDensity,
		default: density,
		step: densityStep
	},
	height: {
		label: 'Tree height',
		unit: 'm',
		min: minHeight,
		max: maxHeight,
		default: height,
		step: heightStep
	}
});

type GroveSite = Readonly<{
	address: string;
	outline: readonly Vec2[];
	holes?: readonly (readonly Vec2[])[];
	groundAt: (point: Vec2) => number;
}>;

function readSite(host: CityAssetHost): GroveSite {
	if (host.kind !== 'parcel') throw new RangeError('Expected a grove parcel');
	const { parcel } = host;
	if ('groundAt' in host)
		return {
			address: parcel.id,
			outline: host.parcel.outline,
			groundAt: host.groundAt,
			holes: host.holes
		};
	if ('site' in host)
		return {
			address: parcel.id,
			outline: host.parcel.outline,
			groundAt: host.site.groundAt ?? (() => host.site.datumZ)
		};
	if (!('corners' in parcel)) throw new RangeError('Expected an addressed grove parcel');
	return {
		address: parcel.id,
		outline: parcel.corners.map(({ position }) => position),
		groundAt: () => parcel.baseZ
	};
}

type Tree = Readonly<{ at: Vec2; radius: number; height: number; pointed: boolean }>;

/** Reads the seeded tree centres, canopy radii and heights on the plan, in meters. */
export function readGrovePlan(
	site: Pick<GroveSite, 'outline' | 'holes'>,
	{ density, height }: Readonly<{ density: number; height: number }>,
	seed: number
): readonly Tree[] {
	const { outline, holes = [] } = site;
	const extent = bounds(
		outline.map(([x, y]): Vec3 => [
			x,
			y,
			/* Exact arithmetic: lift XY points to the zero plane for bounds. */ 0
		])
	);
	if (!extent) return [];
	const [width, depth] = size(extent);
	const area =
		Math.abs(measurePolygon(outline).area) -
		holes.reduce((total, ring) => total + Math.abs(measurePolygon(ring).area), 0);
	if (area <= 0) return [];
	const areaRatio = area / defaults.groveReferenceAreaM2;
	const [minimum, maximum] = defaults.groveTreeCount;
	const densityArea = Math.max(area, defaults.groveMinimumDensityAreaM2);
	const count = Math.min(
		maximum,
		Math.max(minimum, Math.round(density * (densityArea / defaults.groveReferenceAreaM2)))
	);
	const targetHeight = height * Math.min(1, Math.sqrt(areaRatio));
	const index = createPolygonIndex(
		[
			{ id: 'lawn', outline },
			...holes.map((ring, i) => ({ id: 'hole/' + i, outline: ring }))
		].reverse()
	);
	const edges = [outline, ...holes].flatMap((ring) =>
		ring.map((point, i) => [point, ring[(i + 1) % ring.length]] as const)
	);
	const random = Random.create({ seed });
	const trees: Tree[] = [];
	const [short, tall] = defaults.groveHeightVariationRatio;
	const [narrow, wide] = defaults.groveCanopyRadiusRatio;
	for (let i = 0; i < count; i++) {
		const tree = random.derive(String(i));
		const height = targetHeight * tree.number({ min: short, max: tall });
		const radius = height * tree.number({ min: narrow, max: wide });
		const pointed = tree.sample(['pointed', 'rounded'])[0] === 'pointed';
		for (let attempt = 0; attempt < defaults.grovePlantingAttempts; attempt++) {
			const at: Vec2 = [
				extent.min[0] + tree.number() * width,
				extent.min[1] + tree.number() * depth
			];
			if (index.readPoint(at)?.outline !== outline) continue;
			if (edges.some(([a, b]) => measurePointSegmentDistance(at, a, b) < radius)) continue;
			if (
				trees.some(
					(other) => distance(at, other.at) < (other.radius + radius) * defaults.groveSpacingRatio
				)
			)
				continue;
			trees.push({ at, radius, height, pointed });
			break;
		}
	}
	return trees;
}

export const groveAsset: AssetEntry<CityAssetHost> = {
	id: 'park/grove',
	kind: 'park',
	tags: ['forest', 'landscape'],
	params,
	hostKinds: ['parcel'],
	validateHost(host) {
		validateGrovePlan(readSite(host));
	},
	build(host, { density, height }, seed) {
		const site = readSite(host);
		const layers = { lawn: mesh(), trunk: mesh(), canopy: mesh() };
		const rootSite = host.kind === 'parcel' ? host.rootSite : undefined;
		const survey = readSurveyTerrain(rootSite?.terrain);
		const lawnSite = survey
			? {
					...site,
					groundAt: ([x, y]: Vec2) => survey.sampleTerrainHeight(x, y),
					breaks: survey.readTerrainBreaks
				}
			: site;
		const surface = buildGroveLawn(lawnSite, groveLawnLiftM);
		const trees = readGrovePlan(site, { density, height }, seed);
		const terrain = survey ?? readGroveTerrain(surface.triangles, site.groundAt);
		const plants = readGrovePlants(site.address, trees, terrain, seed, rootSite);
		layers.lawn.append(surface.shape);
		for (const [index, tree] of trees.entries()) {
			const [x, y, baseZ] = plants[index].origin;
			const base = baseZ + groveLawnLiftM;
			const trunk = base + tree.height * defaults.groveCanopyBaseRatio;
			layers.trunk.pier([x, y, baseZ], trunk, tree.height * defaults.groveTrunkRadiusRatio);
			layers.canopy.append(readGroveCrown(tree, base, trunk));
		}
		const object = createMeshObject('park/grove', layers, []);
		return attachGroveRoots(
			object,
			plants.flatMap(({ roots }) => roots)
		);
	}
};
