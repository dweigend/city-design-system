import earcut from 'earcut';
import {
	convexHull,
	isConvexCounterclockwise,
	measurePolygon,
	type Vec2
} from '../../core/geometry';
import { readFrontageSegments, readStoreyElevation, type CellSpace } from '../../domain/cell-space';
import { houseScale, houseStyles } from '../../domain/house-court';
import { createHouseOccupancy } from '../../domain/massing';
import type { HouseDocument, Part, Role } from '../house';

type Prism = Extract<Part, { id: `prism-${number}` }>;

export type HouseColumn = Readonly<{
	prisms: readonly Prism[];
	storeys: number;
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
			for (const [index, cell] of space.cells.entries()) {
				const { fromStorey, toStorey, role: cellRole } = occupancy.cells[index];
				// Ground-bearing prisms keep the fitted cell plan and the planned roof datum.
				const storeys = toStorey > fromStorey ? toStorey : 0;
				const role: Role = storeys === 0 ? 'annex' : cellRole === 'wing' ? 'wing' : 'base';
				const prisms = convexPieces(cell.quad.map(toLocal)).map((outlineM): Prism => ({
					kind: 'mass',
					id: `prism-${++count}`,
					options: { type: 'prism', role, outlineM }
				}));
				columns.set(cell.id, { prisms, storeys });
			}
			const parts = [...columns.values()].flatMap(({ prisms, storeys }) =>
				storeys > 0
					? prisms.map((part) => {
							const heightM = readStoreyElevation(space, storeys) - space.baseZ;
							return { ...part, options: { ...part.options, stories: storeys, heightM } };
						})
					: []
			);
			return {
				document: {
					...document,
					base: 'authored' as const,
					parts,
					addedPartCountsByType: { prism: count }
				},
				columns
			};
		}
	};
}
