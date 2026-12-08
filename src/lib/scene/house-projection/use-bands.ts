import { isPointInsideSimpleRing, measurePolygon, type Vec2 } from '../../core/geometry';
import type { CellSpace, CellStorey, StoreyProgram } from '../../domain/cell-space';
import type { HouseBuild } from '../../world/house';
import type { Drawable } from '../surface';
import { houseUseColors, paintHouseUse } from './use-surfaces';
import { houseLevels } from './levels';
import { silhouetteMesh } from './silhouette';

type UseDrawing = Drawable & Readonly<{ functionView?: readonly Drawable[] }>;

/** Projects the occupied volume of fitted parcel prisms as world-meter use bands. Each
 * prism belongs to the cell containing its plan centroid, including convex pieces of a
 * subdivided cell. Only that cell's vertically intersecting storeys can color the prism. */
export function projectHouseUseBands(
	{ geometry }: HouseBuild,
	space: CellSpace,
	readProgram: (row: CellStorey) => StoreyProgram | undefined,
	toLocal: (x: number, y: number) => Vec2,
	id: string
): Drawable[] {
	const rowsByCell = Map.groupBy(space.storeys, ({ cellId }) => cellId);
	const surface = houseLevels.silhouette.surfaces.mass;
	const bands: Drawable[] = [];
	for (const { id: body, bounds, footprintM } of geometry.bodies) {
		const centre = measurePolygon(footprintM).centroid;
		const cell = centre && space.cells.find(({ quad }) => isPointInsideSimpleRing(centre, quad));
		const polygon = footprintM.map(([x, y]) => toLocal(x, y));
		const bottom = bounds.min[2];
		const roof = bounds.max[2];
		const rows = cell ? (rowsByCell.get(cell.id) ?? []) : [];
		let cursor = bottom;
		const draw = (base: number, top: number, use?: StoreyProgram['use']) => {
			if (base >= top) return;
			const drawable: Drawable = {
				...surface,
				id: JSON.stringify([id, body, base]),
				shape: silhouetteMesh(polygon, base, top),
				...(use && { useColor: houseUseColors[use] })
			};
			bands.push(paintHouseUse(drawable));
		};
		for (const row of rows) {
			const base = Math.max(bottom, row.bottomZ);
			const top = Math.min(roof, row.topZ);
			if (base >= top) continue;
			draw(cursor, base);
			draw(base, top, readProgram(row)?.use);
			cursor = top;
		}
		draw(cursor, roof);
	}
	return bands;
}

/** Associates a replacement function view with the original addressed drawing.
 * Normal detail, geometry references and finish IDs remain available on the original drawing. */
export function withHouseUseBands(
	[head, ...rest]: readonly Drawable[],
	bands: readonly Drawable[]
): Drawable[] {
	if (!head) return [];
	const first: UseDrawing = { ...head, functionView: bands };
	return [first, ...rest.map((part): UseDrawing => ({ ...part, functionView: [] }))];
}

/** Selects a part's function drawing, retaining ordinary drawable geometry for other assets. */
export function readHouseUseDrawing(part: UseDrawing): readonly Drawable[] {
	return part.functionView ?? [paintHouseUse(part)];
}
