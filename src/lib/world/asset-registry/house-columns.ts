import earcut from 'earcut';
import {
	convexHull,
	distance,
	isConvexCounterclockwise,
	measurePolygon,
	type Vec2
} from '../../core/geometry';
import { readFrontageSegments, readStoreyElevation, type CellSpace } from '../../domain/cell-space';
import { houseScale, houseStyles } from '../../domain/house-court';
import { createHouseOccupancy } from '../../domain/massing';
import { memberSections } from '../../domain/structure';
import type { HouseDocument, Part, Role } from '../house';

type Prism = Extract<Part, { id: `prism-${number}` }>;

export type HouseColumn = Readonly<{
	prisms: readonly Prism[];
	supports: readonly Prism[];
	fromStorey: number;
	toStorey: number;
}>;

function readSitePose(ring: readonly Vec2[], space: CellSpace) {
	const [frontage] = readFrontageSegments(space);
	const [a, b] = frontage ?? [ring[0], ring[1]];
	const rotate = Math.atan2(b[1] - a[1], b[0] - a[0]);
	const at = measurePolygon(ring).centroid ?? a;
	const cos = Math.cos(rotate);
	const sin = Math.sin(rotate);
	const toLocal = ([x, y]: Vec2): Vec2 => {
		const dx = x - at[0];
		const dy = y - at[1];
		return [dx * cos + dy * sin, dy * cos - dx * sin];
	};
	return {
		site: { kind: 'polygon', at, rotate, footprint: ring.map(toLocal) } as const,
		toLocal,
		frontage
	};
}

function convexPieces(ring: readonly Vec2[]) {
	const hull = convexHull(ring);
	if (
		isConvexCounterclockwise(ring) ||
		Math.abs(measurePolygon(hull).area - measurePolygon(ring).area) <= Number.EPSILON
	)
		return [hull];
	const triangles = earcut(ring.flat());
	const pieces: (readonly Vec2[])[] = [];
	for (let i = 0; i < triangles.length; i += 3)
		pieces.push(convexHull(triangles.slice(i, i + 3).map((vertex) => ring[vertex])));
	return pieces;
}

function towards([x, y]: Vec2, [u, v]: Vec2, ratio: number): Vec2 {
	return [x + (u - x) * ratio, y + (v - y) * ratio];
}

// FORM-13: edge piers give raised prisms real roof seats and leave the middle open.
function cornerPiers(outline: readonly Vec2[]): readonly (readonly Vec2[])[] {
	const widthM = memberSections.heavy.widthM;
	return [0, Math.floor(outline.length / 2)].map((index) => {
		const corner = outline[index];
		const next = outline[(index + 1) % outline.length];
		const previous = outline[(index + outline.length - 1) % outline.length];
		return [
			corner,
			towards(corner, next, Math.min(1 / 2, widthM / distance(corner, next))),
			towards(corner, previous, Math.min(1 / 2, widthM / distance(corner, previous)))
		];
	});
}

export function prepareHouseColumns(ring: readonly Vec2[], space: CellSpace) {
	const { site, toLocal, frontage } = readSitePose(ring, space);
	return {
		site,
		author(document: HouseDocument, fillProfile: boolean) {
			const columns = new Map<string, HouseColumn>();
			if (!frontage) return { document, columns };
			const style = houseStyles[document.style];
			const occupancy = createHouseOccupancy(
				space,
				{ ...document.inputs, seed: document.seed },
				{
					styleId: style.id,
					tendencies: style.occupancy,
					largeCourt: style.large.court,
					largeRoofHasFigure: style.large.roof.some((kind) => kind !== 'flat')
				},
				{ scale: houseScale(space), fillProfile }
			);
			let count = 0;
			const plans = space.cells.map((cell, index) => {
				const { fromStorey, toStorey, role: cellRole } = occupancy.cells[index];
				const role: Role = toStorey <= fromStorey ? 'annex' : cellRole === 'wing' ? 'wing' : 'base';
				const outlines = convexPieces(cell.quad.map(toLocal));
				const prisms = outlines.map((outlineM): Prism => ({
					kind: 'mass',
					id: `prism-${++count}`,
					options: { type: 'prism', role, outlineM }
				}));
				return { id: cell.id, fromStorey, toStorey, outlines, prisms };
			});
			const parts: Prism[] = [];
			const bearingParts: Prism[] = [];
			for (const { id, fromStorey, toStorey, outlines, prisms } of plans) {
				const bottomZ = readStoreyElevation(space, fromStorey);
				const elevationM = bottomZ - space.baseZ;
				const supports =
					fromStorey > 0
						? outlines.flatMap(cornerPiers).map((outlineM): Prism => ({
								kind: 'mass',
								id: `prism-${++count}`,
								options: { type: 'prism', role: 'base', outlineM, heightM: elevationM }
							}))
						: [];
				columns.set(id, { prisms, supports, fromStorey, toStorey });
				const stories = toStorey - fromStorey;
				if (stories <= 0) continue;
				const heightM = readStoreyElevation(space, toStorey) - bottomZ;
				for (const part of prisms)
					parts.push({ ...part, options: { ...part.options, stories, heightM, elevationM } });
				bearingParts.push(...supports);
			}
			return {
				document: {
					...document,
					base: 'authored' as const,
					parts: [...parts, ...bearingParts],
					addedPartCountsByType: { prism: count }
				},
				columns
			};
		}
	};
}
