import { defaults } from '../../../config/city-volume-projection';
import { required } from '../../core/invariant';
import type { CityLattice } from '../../domain/city-volume';
import { readLevelIndex } from '../../domain/city-volume';
import { districtSurfaces, planningStudy, type Drawable } from '../surface';
import { mesh } from './mesh';

/** Draws an addressed lattice in world meters using its member segments and top caps.
 * Horizontal members are grouped by their canonical level. One stroke marks every storey,
 * with heavier reference lines every tenth plane and on the uprights. Empty lattices draw nothing. */
export function projectStoreyLattice(lattice: CityLattice): Drawable[] {
	const { cells, nodes, bayCorners, faces, edges, datumZ, levelHeightM } = lattice;
	if (!cells.length) return [];
	const point = new Map(nodes.map(({ id, position }) => [id, position]));
	const fine: number[] = [];
	const guides: number[] = [];
	for (const { from, to } of edges) {
		const a = required(point.get(from), 'member start');
		const b = required(point.get(to), 'member end');
		const level = readLevelIndex(datumZ, a[2], levelHeightM);
		const isStorey = a[2] === b[2] && level % defaults.storeyGuideInterval !== 0;
		(isStorey ? fine : guides).push(...a, ...b);
	}
	const topByColumn = new Map(cells.map((bay) => [bay.planCellId, bay.ceilingFace]));
	const faceById = new Map(faces.map((face) => [face.id, face]));
	const corners = new Map(bayCorners.map(({ id, position }) => [id, position]));
	const roof = mesh();
	for (const faceId of topByColumn.values()) {
		const { corners: ring } = required(faceById.get(faceId), 'last storey cap');
		const offset = roof.positions.length / 3;
		for (const id of ring) roof.positions.push(...required(corners.get(id), 'roof point'));
		for (let i = 1; i < ring.length - 1; i++) roof.indices.push(offset, offset + i, offset + i + 1);
	}
	const { stroke, ...surface } = planningStudy.lattice;
	return [
		{ id: 'storey-caps', shape: roof, ...districtSurfaces.detached, flat: true },
		...[
			{ id: 'storey-chords', strokeSegments: fine, width: defaults.storeyChordStrokePx },
			{ id: 'storey-guides', strokeSegments: guides, width: defaults.storeyGuideStrokePx }
		]
			.filter(({ strokeSegments }) => strokeSegments.length)
			.map(({ id, strokeSegments, width }): Drawable => ({
				id,
				shape: mesh(),
				...surface,
				preserveColor: true,
				fillVisible: false,
				strokeSegments,
				stroke: { ...stroke, width }
			}))
	];
}
