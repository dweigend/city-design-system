import { columnFootingWidthM } from '../../../config/architecture-growth';
import type { Vec2 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { AddressCell, FacePatch } from '../../domain/address-space';
import { readLevelMatch, type CityLattice } from '../../domain/city-volume';
import {
	isAlteredBody,
	readBodyPatches,
	type ModuleBody,
	type Occupancy
} from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import {
	readFittedGroundPatch,
	foundationDepthM,
	type BearingLayout,
	type StructureSite
} from '../architecture-structure';

/** Mirrors each occupied datum floor into its attached basement, with the same owner.
 * The basement is derived anew from the ground footprint after every occupancy edit. */
export function readFoundedOccupancy(
	{ space, lattice }: Pick<ArchitectureSite, 'space' | 'lattice'>,
	occupancy: Occupancy,
	belowGrade: Occupancy = new Map()
) {
	const { basementLevel } = lattice;
	if (basementLevel === undefined) {
		if (belowGrade.size) throw new RangeError('This address space has no below-grade cells');
		return new Map(occupancy);
	}
	const result = deriveFootprintBasements(space, occupancy, basementLevel);
	for (const [id, owner] of belowGrade) {
		if (space.cell(id)?.level !== basementLevel)
			throw new RangeError(`Unknown below-grade cell ${id}`);
		result.set(id, owner);
	}
	return result;
}

function deriveFootprintBasements(
	space: ArchitectureSite['space'],
	occupancy: Occupancy,
	level: number
) {
	const result = new Map(occupancy);
	for (const id of occupancy.keys()) if (readBasementNeighbor(space, id, level)) result.delete(id);
	for (const [id, owner] of occupancy) {
		const cell = space.cell(id);
		if (cell?.level !== 0) continue;
		for (const { across } of cell.faces)
			if (readBasementNeighbor(space, across, level)) result.set(across, owner);
	}
	return result;
}

function readBasementNeighbor(
	space: ArchitectureSite['space'],
	across: string | null,
	level: number
): across is string {
	return across !== null && space.cell(across)?.level === level;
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
			const cell = patch.cell === null ? undefined : site.space.cell(patch.cell);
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
	const placed = readFittedFootprints(bodies, space);
	const coveredFeet = new Set(frame?.foundedJoints);
	const parts = [...occupancy].flatMap(([id, owner]) => {
		const cell = space.cell(id);
		return cell ? readCellPads(cell, occupancy, lattice, placed.get(owner), coveredFeet) : [];
	});
	if (frame) parts.push(...readColumnFootings(frame, coveredFeet));
	return parts;
}

function readCellPads(
	cell: AddressCell,
	occupancy: Occupancy,
	lattice: CityLattice,
	fitted: FittedFootprint | undefined,
	coveredFeet: Set<string>
) {
	const pads: Part[] = [];
	for (const face of cell.faces) {
		const top = readFoundationPlane(cell, face, lattice, occupancy);
		if (top === undefined) continue;
		for (const joint of face.vertices) coveredFeet.add(joint);
		const part = readPadPart(cell.id, face, top, fitted);
		if (part) pads.push(part);
	}
	return pads;
}

type FittedFootprint = {
	patches: ModuleBody['patches'];
	useFittedFloor: boolean;
	nominal: ReturnType<typeof readBodyPatches>;
};

function readFittedFootprints(bodies: readonly ModuleBody[], space: ArchitectureSite['space']) {
	return new Map<string, FittedFootprint>(
		bodies.filter(isAlteredBody).map(({ id, cells, patches, placement, inserted }) => [
			id,
			{
				patches,
				useFittedFloor: Boolean(placement || inserted),
				nominal: readBodyPatches({ space, rights: [] }, cells)
			}
		])
	);
}

function readPadPart(
	id: string,
	face: FacePatch,
	top: number,
	fitted?: FittedFootprint
): Part | undefined {
	const ground = fitted && readFittedGroundPatch(fitted.patches, fitted.nominal, id);
	if (fitted && !ground) return;
	const bottom = fitted?.useFittedFloor ? ground : undefined;
	const ring = bottom?.inset ?? face.loop;
	const polygon = ring.toReversed().map(([x, y]): Vec2 => [x, y]);
	const contact = bottom ? Math.min(...ring.map(([, , z]) => z)) : top;
	return {
		id: encodeKey(['foundation', id, face.id]),
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon,
			base: Math.min(top, contact) - foundationDepthM,
			top: contact
		}
	};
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
