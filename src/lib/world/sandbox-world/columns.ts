import {
	bounds,
	interpolation,
	readLoopAreaVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { buildPrismFaces } from '../../domain/house-dress';
import type { SandboxPlacement } from '../../domain/sandbox-document';
import type { DressSurface, HouseBodyGeometry } from '../house';
import { readOccupiedColumn, type PlacedSandboxHouse } from './house';

type Ring = readonly Vec3[];

function splitFace(face: Ring, side: (point: Vec3) => number) {
	const inside: Vec3[] = [];
	const outside: Vec3[] = [];
	for (const [i, a] of face.entries()) {
		const b = face[(i + 1) % face.length];
		const start = side(a);
		const end = side(b);
		if (start >= 0) inside.push(a);
		if (start <= 0) outside.push(a);
		if ((start < 0 && end > 0) || (start > 0 && end < 0)) {
			const crossing = interpolation(a, b, start / (start - end));
			inside.push(crossing);
			outside.push(crossing);
		}
	}
	return { inside, outside };
}

function hasArea(ring: Ring) {
	return ring.length >= 3 && readLoopAreaVector(ring).some((area) => area !== 0);
}

function outsideColumn(face: Ring, quad: readonly Vec2[]) {
	const kept: Ring[] = [];
	let inside = face;
	for (const [i, [x, y]] of quad.entries()) {
		const [u, v] = quad[(i + 1) % quad.length];
		const side = ([a, b]: Vec3) => (u - x) * (b - y) - (v - y) * (a - x);
		if (inside.every((point) => side(point) <= 0)) return [...kept, inside];
		const split = splitFace(inside, side);
		if (hasArea(split.outside)) kept.push(split.outside);
		inside = split.inside;
		if (!hasArea(inside)) break;
	}
	return kept;
}

/** Applies saved addressed columns to the sandbox's display geometry. The engine's build and
 * its force readings remain the source for the fitted house before these placement edits. */
export function readEditedHouseBuild(
	house: PlacedSandboxHouse,
	overrides: SandboxPlacement['cellOverrides']
): PlacedSandboxHouse['build'] {
	const { build } = house;
	if (!overrides) return build;
	const columns = house.space.cells.flatMap(({ id }, index) => {
		const column = Object.hasOwn(overrides, id) && readOccupiedColumn(house, id);
		return column ? [{ ...column, index }] : [];
	});
	if (!columns.length) return build;
	const trim = (faces: readonly Ring[]) =>
		columns.reduce(
			(current, { cell }) => current.flatMap((face) => outsideColumn(face, cell.quad)),
			faces
		);
	const { bodies, dress, ...geometry } = build.geometry;
	const editedBodies = bodies.flatMap((body): HouseBodyGeometry[] => {
		const polygonalFaces = trim(body.polygonalFaces);
		const extent = bounds(polygonalFaces.flat());
		if (!extent) return [];
		const faces = body.faces.flatMap((face) =>
			trim([face.outerM]).map((outerM) =>
				outerM === face.outerM ? face : { ...face, outerM, holesM: [] }
			)
		);
		return [{ ...body, bounds: extent, faces, polygonalFaces }];
	});
	const slot = bodies[0]?.slot ?? 'body';
	for (const { cell, baseZ, topZ, index } of columns) {
		if (baseZ >= topZ) continue;
		const polygonalFaces = buildPrismFaces(cell.quad, baseZ, topZ);
		const extent = bounds(polygonalFaces.flat());
		if (!extent) continue;
		const band = house.cells.find(({ id }) => id === cell.id);
		editedBodies.push({
			id: `annex-${index + 1}`,
			role: 'annex',
			type: 'box',
			slot,
			bounds: extent,
			footprintM: cell.quad,
			elevationM: baseZ,
			heightM: topZ - baseZ,
			stories: band ? band.toStorey - band.fromStorey : 0,
			faces: [],
			polygonalFaces,
			infrastructurePorts: [],
			waterStorage: []
		});
	}
	const trimDress = <T extends DressSurface>(items: readonly T[]) =>
		items.flatMap((item) => {
			const faces = trim(item.faces);
			return faces.length ? [{ ...item, faces }] : [];
		});
	return {
		...build,
		geometry: {
			...geometry,
			bodies: editedBodies,
			dress: {
				...dress,
				roofs: trimDress(dress.roofs),
				rims: trimDress(dress.rims),
				canopies: trimDress(dress.canopies),
				openings: trimDress(dress.openings),
				plantings: trimDress(dress.plantings)
			}
		}
	};
}
