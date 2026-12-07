import {
	bounds,
	displacement,
	interpolation,
	measurePolygon,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import type { FacePatch } from '../../domain/address-space';
import { readRotation } from './body-transform';
import type { HouseBuildContext, HouseDocument } from './contract';

export type BodySite = Readonly<{
	center: Vec3;
	floorTriangles: readonly (readonly Vec2[])[];
	areaM2: number;
	extent: Bounds3;
	yaw: number;
	datumZ: number;
	storyHeightM: number;
}>;

export function readFloorTriangles(face: FacePatch) {
	const points = new Map(face.vertices.map((vertex, index) => [vertex, face.loop[index]]));
	return face.triangles.map((triangle) =>
		triangle.toReversed().map((vertex): Vec2 => {
			const [east, north] = required(points.get(vertex), 'face triangle vertex');
			return [east, north];
		})
	);
}

function readSiteArea({ site, inputs }: HouseDocument, triangles: BodySite['floorTriangles']) {
	// Polygon sites retain their authored, untransformed coordinates.
	if (site.kind === 'polygon')
		return site.footprint ? measurePolygon(site.footprint).area : inputs.width ** 2;
	return triangles.reduce((area, triangle) => area + measurePolygon(triangle).area, 0);
}

export function readBodySite(document: HouseDocument, context: HouseBuildContext): BodySite {
	const { datumZ, levelHeightM: storyHeightM } = context.lattice;
	const { site } = document;
	const yaw = site.kind === 'polygon' ? (site.rotate ?? 0) : 0;
	const unturn = readRotation({ yaw: -yaw });
	const selected = new Set(context.siteCells);
	const faces = context.addressSpace.cells.flatMap(({ id, faces }) =>
		selected.has(id) ? faces : []
	);
	const points = faces.flatMap(({ loop }) => loop);
	const floorTriangles = faces
		.filter(({ normal, loop }) => normal[2] < 0 && loop.every((point) => point[2] === datumZ))
		.flatMap(readFloorTriangles);
	const reference = points[0];
	if (!reference) throw new RangeError('A house body phase requires addressed site cells');
	const extent = bounds(points.map((point) => unturn(displacement(reference, point))));
	if (!extent) throw new RangeError('A house body phase requires addressed site cells');
	const [eastOffset, northOffset] = readRotation({ yaw })(
		interpolation(extent.min, extent.max, /* Exact arithmetic: midpoint of the site bounds. */ 0.5)
	);
	return {
		extent,
		center: [reference[0] + eastOffset, reference[1] + northOffset, datumZ],
		yaw,
		datumZ,
		storyHeightM,
		floorTriangles,
		areaM2: readSiteArea(document, floorTriangles)
	};
}
