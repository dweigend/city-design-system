import { distance, interpolation, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import {
	readFootprint,
	type buildBasementExcavation,
	type buildBearingFoundation,
	type buildCulturalRemains,
	type buildSubsurfaceUtility,
	type TerrainSampler
} from '../../domain/subsurface';
import type { VolumePassport } from '../../domain/volume-passport';

type SiteFooting = ReturnType<typeof buildBearingFoundation>;
type SiteBasement = ReturnType<typeof buildBasementExcavation>;
type SiteUtility = ReturnType<typeof buildSubsurfaceUtility>;

export function volumeOf(bounds: Bounds3, footprint?: readonly Vec2[]) {
	return readFootprint(bounds, footprint).area * (bounds.max[2] - bounds.min[2]);
}

const foundingState = /* Exact arithmetic: first phase, with no age, vacancy duration or damage. */ 0;

export function passport(
	address: string,
	siteAddress: string,
	volumeM3: number,
	use: VolumePassport['use'],
	foundation: VolumePassport['foundation'],
	material: string
): VolumePassport {
	return {
		address,
		siteAddress,
		cells: [address],
		datum: 'below',
		use,
		volumeM3,
		age: { buildPhase: foundingState, ageTicks: foundingState },
		damage: foundingState,
		vacancy: { vacant: use === 'remains', ticks: foundingState },
		owner: { ensembleId: siteAddress, ownerId: siteAddress },
		foundation,
		provenance: { material, history: [address] }
	};
}

export function buildRemainsVolume(
	item: NonNullable<ReturnType<typeof buildCulturalRemains>>,
	datumZ: number
): VolumePassport {
	const record = passport(
		item.address,
		item.siteAddress,
		volumeOf(item.bounds),
		'remains',
		{
			kind: 'buried-remains',
			bearingStratum: 'cultural',
			depthM: Math.max(0, datumZ - item.bounds.min[2])
		},
		'masonry'
	);
	return {
		...record,
		age: { ...record.age, ageTicks: item.ageTicks },
		provenance: { ...record.provenance, history: [`${item.kind}:${item.address}`] }
	};
}

export function buildFoundationVolumes(footings: readonly SiteFooting[], siteAddress: string) {
	return footings.map(({ address, kind, bearingStratum, bounds, footprint, depthM }) =>
		passport(
			address,
			siteAddress,
			volumeOf(bounds, footprint),
			'utility',
			{ kind, bearingStratum, depthM },
			'foundation-stock'
		)
	);
}

export function buildBasementVolumes(
	basements: readonly SiteBasement[],
	siteAddress: string,
	datumZ: number
) {
	return basements.map(({ address, bounds, footprint, excavation }) =>
		passport(
			address,
			siteAddress,
			volumeOf(bounds, footprint),
			'storage',
			{
				kind: 'basement',
				bearingStratum: excavation.at(-1)?.stratum ?? 'survey-base',
				depthM: datumZ - bounds.min[2]
			},
			'basement-stock'
		)
	);
}

function readRouteMaxDepth(route: readonly Vec3[], terrain: TerrainSampler) {
	const depthAt = ([x, y, z]: Vec3) => terrain.sampleTerrainHeight(x, y) - z;
	let maxDepth = Math.max(...route.map(depthAt));
	for (let i = 1; i < route.length; i++) {
		const a = route[i - 1];
		const b = route[i];
		const pa: Vec2 = [a[0], a[1]];
		const pb: Vec2 = [b[0], b[1]];
		for (const split of terrain.readTerrainBreaks([pa, pb])) {
			const start = split(pa);
			const end = split(pb);
			if (start * end < 0)
				maxDepth = Math.max(maxDepth, depthAt(interpolation(a, b, start / (start - end))));
		}
	}
	return maxDepth;
}

export function buildUtilityVolumes(
	utilities: readonly SiteUtility[],
	siteAddress: string,
	terrain: TerrainSampler
) {
	return utilities.map((item) => {
		const volumeM3 =
			item.kind === 'cistern'
				? volumeOf(item.bounds)
				: Math.PI *
					item.radiusM ** 2 *
					item.route.slice(1).reduce((sum, p, i) => sum + distance(item.route[i], p), 0);
		const depthAt = ([x, y, z]: Vec3) => terrain.sampleTerrainHeight(x, y) - z;
		const depthM =
			item.kind === 'cistern'
				? depthAt([...readFootprint(item.bounds).centroid, item.bounds.min[2]])
				: readRouteMaxDepth(item.route, terrain);
		return passport(
			item.address,
			siteAddress,
			volumeM3,
			item.kind === 'cistern' ? 'cistern' : 'utility',
			{ kind: 'shallow', bearingStratum: 'surveyed-soil', depthM },
			'service-stock'
		);
	});
}
