import { houseDressDefaults } from '../../../config/house';
import { bounds, measurePolygon, readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import { bounds as readObjectBounds } from '../../core/object';
import type { Random } from '../../core/random';
import {
	buildCourtTree,
	buildDressField,
	dressPlaneToleranceM,
	readBodyDressPatch
} from '../../domain/house-dress';
import type { BodyFace } from '../../domain/module-body';
import { clipToOutline, familyNames, type Family } from '../../domain/material';
import {
	buildAssetResult,
	domeApexMountTag,
	readAsset,
	UnknownAssetError,
	WrongAssetHostError
} from '../asset-registry';
import { intersectsBody } from './body-collision';
import type { BodySite } from './body-site';
import type { PlacedBody } from './body-state';
import type {
	DressOptions,
	DressSurface,
	HouseAssetGeometry,
	HouseBodyGeometry,
	HouseFieldGeometry
} from './contract';
import { matchesDressSide, readWallExposure, readWallRectangle } from './dress-walls';
import type { DressedBody } from './dress-state';
import type { RoofDecision } from './dress-roofs';
import { fitsSitePlan } from './site-placement';

function readGroundPlan([east, north]: Vec2) {
	const half = houseDressDefaults.courtTreePlanM / 2;
	return [
		[east - half, north - half],
		[east + half, north - half],
		[east + half, north + half],
		[east - half, north + half]
	] satisfies Vec2[];
}

export function readCourtTree(
	site: BodySite,
	bodies: readonly PlacedBody[],
	host: PlacedBody,
	id: string
) {
	const [east, north] = site.center;
	const candidates: Vec2[] = [
		[east, north],
		...site.floorTriangles.map((triangle) => readVertexMean(triangle))
	];
	for (const point of candidates) {
		const plan = readGroundPlan(point);
		if (!fitsSitePlan(plan, site)) continue;
		const tree = buildCourtTree(plan, site.datumZ);
		const trunk = tree.trunk();
		const crown = tree.crown();
		if (bodies.some((body) => intersectsBody(trunk, body) || intersectsBody(crown, body))) continue;
		return [
			{ id: `${id}/trunk`, body: host.id, slot: 'trunk', faces: trunk },
			{ id: `${id}/crown`, body: host.id, slot: 'crown', faces: crown }
		] satisfies DressSurface[];
	}
	return [];
}

function readFieldFamily(family: string | undefined): Family | undefined {
	return familyNames.find((name) => name === (family ?? 'board'));
}

export function readFields(
	{ body, walls, opening, roof }: DressedBody,
	geometry: HouseBodyGeometry,
	options: DressOptions,
	key: string
): HouseFieldGeometry[] {
	const family = readFieldFamily(options.family);
	if (!family) return [];
	const wallPieces = walls.flatMap<BodyFace>((wall) => {
		const source = geometry.faces.find(({ id }) => id.face === wall.face.id);
		if (!source || !matchesDressSide(body, wall.face, options.side)) return [];
		return readWallExposure(wall, opening.neighbors).rectangles.map((rectangle) => ({
			...source,
			outerM: readWallRectangle(wall.frame, rectangle),
			holesM: []
		}));
	});
	const roofFace = geometry.faces.find(({ id }) => id.face === roof?.face);
	if (roofFace && roof?.shape === 'flat' && (options.side === undefined || options.side === 'top'))
		wallPieces.push({ ...roofFace, holesM: [] });
	return wallPieces.map((face, index) => {
		const patch = readBodyDressPatch(face);
		const field = buildDressField(patch, family, { moduleScale: options.pitchM });
		return {
			...field,
			id: `${key}/${body.id}/${face.id.face}/${index}`,
			body: body.id,
			slot: 'field'
		};
	});
}

function fitsAsset(
	assetBounds: NonNullable<ReturnType<typeof bounds>>,
	footprint: readonly Vec2[]
) {
	const [west, south] = assetBounds.min;
	const [east, north] = assetBounds.max;
	const plan: Vec2[] = [
		[west, south],
		[east, south],
		[east, north],
		[west, north]
	];
	const area = (east - west) * (north - south);
	return (
		area > 0 &&
		measurePolygon(clipToOutline(plan, footprint)).area >= area - dressPlaneToleranceM ** 2
	);
}

function readAssetPosition(roof: RoofDecision, tags: readonly string[]): Vec3 | undefined {
	const [east, north] = readVertexMean(roof.footprint);
	if (tags.includes(domeApexMountTag)) {
		if (roof.shape === 'dome') return [east, north, roof.elevationM + roof.riseM];
		return;
	}
	if (roof.shape === 'flat') return [east, north, roof.elevationM];
}

export function readDressAsset(
	roof: RoofDecision,
	asset: string,
	key: string,
	random: Random
): { geometry: HouseAssetGeometry; topM: number } | undefined {
	try {
		const { hostKinds, tags } = readAsset(asset);
		if (!hostKinds.includes('ground')) return;
		const positionM = readAssetPosition(roof, tags);
		if (!positionM) return;
		const seed = random.derive(`${roof.body}/asset`).seed;
		const product = buildAssetResult(asset, { kind: 'ground', point: positionM }, {}, seed);
		const assetBounds = product.bounds ?? readObjectBounds(product.object);
		if (!fitsAsset(assetBounds, roof.footprint)) return;
		return {
			topM: assetBounds.max[2],
			geometry: {
				id: `${key}/${roof.body}`,
				body: roof.body,
				slot: 'asset',
				asset,
				positionM,
				yaw: /* Exact arithmetic: use the registry's unturned placement. */ 0,
				seed
			}
		};
	} catch (error) {
		if (
			error instanceof UnknownAssetError ||
			error instanceof WrongAssetHostError ||
			error instanceof RangeError
		)
			return;
		throw error;
	}
}
