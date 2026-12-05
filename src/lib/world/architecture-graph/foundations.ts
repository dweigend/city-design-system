import { columnFootingWidthM, foundationDepthM } from '../../../config/architecture-growth';
import type { Vec2 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { AddressCell, FacePatch } from '../../domain/address-space';
import { readLevelMatch, type CityLattice } from '../../domain/city-volume';
import {
	readBodyPatches,
	readFacing,
	type ModuleBody,
	type Occupancy
} from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import {
	readFittedGroundContact,
	type BearingLayout,
	type StructureSite
} from '../architecture-structure';

/** Mirrors each occupied datum floor into its attached basement, with the same owner.
 * The basement is derived anew from the ground footprint after every occupancy edit. */
export function readFoundedOccupancy({ space, lattice }: ArchitectureSite, occupancy: Occupancy) {
	const result = new Map(occupancy);
	const { basementLevel } = lattice;
	if (basementLevel === undefined) return result;
	for (const id of occupancy.keys()) if (space.cell(id)?.level === basementLevel) result.delete(id);
	for (const [id, owner] of occupancy) {
		const cell = space.cell(id);
		if (!cell) continue;
		if (cell.level !== 0) continue;
		for (const { across } of cell.faces)
			if (across !== null && space.cell(across)?.level === basementLevel) result.set(across, owner);
	}
	return result;
}

function readFoundationPlane(
	cell: AddressCell,
	face: FacePatch,
	{ datumZ, levelHeightM }: CityLattice,
	occupancy: Occupancy
) {
	if (cell.level > 0 || face.normal[2] >= 0 || (face.across !== null && occupancy.has(face.across)))
		return;
	const top = datumZ - cell.depth * levelHeightM;
	if (face.loop.every((point) => readLevelMatch(point[2], top, levelHeightM))) return top;
}

/** Finds the nominal bearing plane at the lowest floor of each occupied body. */
export function readFoundationLevels({ bodies, occupancy, site }: StructureSite) {
	const levels = new Map<string, number>();
	for (const { id, patches } of bodies) {
		const base = Math.min(...patches.flatMap(({ loop }) => loop.map(([, , z]) => z)));
		for (const patch of patches) {
			const cell = site.space.cell(patch.cell);
			const plane = cell && readFoundationPlane(cell, patch, site.lattice, occupancy);
			if (plane === undefined || !readLevelMatch(base, plane, site.lattice.levelHeightM)) continue;
			levels.set(id, plane);
			break;
		}
	}
	return levels;
}

/** Bearing pads follow the exposed lowest footprints (FORM-8, FORM-14). */
export function readFoundations(
	{ space, lattice }: Pick<StructureSite['site'], 'space' | 'lattice'>,
	occupancy: Occupancy,
	frame?: BearingLayout,
	bodies: readonly ModuleBody[] = []
): Part[] {
	const parts: Part[] = [];
	const placed = new Map(
		bodies
			.filter((body) => body.inserted || body.placement)
			.map(({ id, cells, patches, placement }) => [
				id,
				{
					patches,
					floors: Map.groupBy(patches, ({ cell }) => cell),
					nominal: placement ? readBodyPatches({ space, rights: [] }, cells) : undefined
				}
			])
	);
	const coveredFeet = frame && new Set<string>();
	for (const id of occupancy.keys()) {
		const cell = space.cell(id);
		if (!cell || cell.level > 0) continue;
		for (const face of cell.faces) {
			const top = readFoundationPlane(cell, face, lattice, occupancy);
			if (top === undefined) continue;
			if (coveredFeet) for (const joint of face.vertices) coveredFeet.add(joint);
			const owner = occupancy.get(id);
			const fitted = owner === undefined ? undefined : placed.get(owner);
			if (fitted?.nominal && !readFittedGroundContact(fitted.patches, fitted.nominal, id)) continue;
			const bottom = fitted?.floors
				.get(id)
				?.find((patch) => patch.id === face.id || readFacing(patch.normal) === 'floor');
			if (fitted && !bottom) continue;
			const ring = bottom?.inset ?? face.loop;
			const polygon = ring.toReversed().map(([x, y]): Vec2 => [x, y]);
			const contact = bottom ? Math.min(...ring.map(([, , z]) => z)) : top;
			parts.push({
				id: encodeKey(['foundation', id, face.id]),
				slot: 'foundation',
				shape: {
					kind: 'prism',
					polygon,
					base: Math.min(top, contact) - foundationDepthM,
					top: contact
				}
			});
		}
	}
	if (frame && coveredFeet) parts.push(...readColumnFootings(frame, coveredFeet));
	return parts;
}

function readColumnFootings(frame: BearingLayout, coveredFeet: ReadonlySet<string>) {
	const parts: Part[] = [];
	const half = columnFootingWidthM / /* Exact arithmetic: half the footing width. */ 2;
	for (const {
		id,
		position: [x, y, top],
		support
	} of frame.joints) {
		if (support === 'free' || coveredFeet.has(id)) continue;
		const polygon = [
			[x - half, y - half],
			[x + half, y - half],
			[x + half, y + half],
			[x - half, y + half]
		] as const;
		parts.push({
			id: encodeKey(['foundation', 'column', id]),
			slot: 'foundation',
			shape: { kind: 'prism', polygon, base: top - foundationDepthM, top }
		});
	}
	return parts;
}
