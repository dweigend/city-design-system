import { crossProduct, displacement, dotProduct, type Vec3 } from '../../core/geometry';
import type { AddressCell, FacePatch } from '../../domain/address-space';
import type { ModulePassportRegister, ModuleSite, Occupancy } from '../../domain/module-body';
import type { VolumeFace, VolumePassport } from '../../domain/volume-passport';
import { required } from '../../core/invariant';
import { passport } from './site-passports';

type OccupiedSite = Pick<ModuleSite, 'space'> & {
	passport?: ModulePassportRegister;
	lattice?: Readonly<{ datumZ: number }>;
};
export type OccupiedVolumeUses = Readonly<
	Record<
		string,
		Readonly<{
			use: VolumePassport['use'];
			owner: VolumePassport['owner'];
			material: string;
		}>
	>
>;

function readFaceVolume({ loop, vertices, triangles }: FacePatch, origin: Vec3) {
	const relative = new Map(vertices.map((id, i) => [id, displacement(origin, loop[i])]));
	const point = (id: string) => required(relative.get(id), 'face triangle vertex');
	const determinantVolume = /* Exact arithmetic: a tetrahedron has one sixth of the determinant volume. */ 6;
	return triangles.reduce(
		(sum, [a, b, c]) =>
			sum + dotProduct(point(a), crossProduct(point(b), point(c))) / determinantVolume,
		0
	);
}

function readCellVolume({ faces }: AddressCell) {
	const origin = faces[0].loop[0];
	return Math.abs(faces.reduce((sum, face) => sum + readFaceVolume(face, origin), 0));
}

function readVolumeRecord(
	address: string,
	cells: readonly AddressCell[],
	site: string,
	authored: OccupiedVolumeUses[string] | undefined,
	datumZ: number
): VolumePassport {
	const depthM = Math.max(
		0,
		...cells.flatMap(({ faces }) => faces.flatMap(({ loop }) => loop.map(([, , z]) => datumZ - z)))
	);
	const use = authored ? authored.use : 'residential';
	const record = passport(
		address,
		site,
		cells.reduce((sum, cell) => sum + readCellVolume(cell), 0),
		use,
		{ kind: depthM > 0 ? 'basement' : 'shallow', bearingStratum: 'surveyed-soil', depthM },
		authored ? authored.material : 'building-stock'
	);
	const cellIds = cells.map(({ id }) => id);
	return {
		...record,
		cells: cellIds,
		datum: cells.every(({ depth }) => depth > 0) ? 'below' : 'above',
		owner: authored ? authored.owner : record.owner,
		vacancy: { ...record.vacancy, vacant: use === 'vacant' || use === 'remains' },
		provenance: { ...record.provenance, history: [address, ...cellIds] }
	};
}

export function readOccupiedSharedFaces(space: ModuleSite['space'], occupancy: Occupancy) {
	return space.cells.flatMap((cell) => {
		const owner = occupancy.get(cell.id);
		if (owner === undefined) return [];
		return cell.faces.flatMap(({ across, normal }): VolumeFace[] => {
			if (across === null || cell.id >= across || !occupancy.has(across)) return [];
			if (occupancy.get(across) === owner) return [];
			return [
				{
					a: cell.id,
					b: across,
					orientation:
						Math.abs(normal[2]) > Math.hypot(normal[0], normal[1]) ? 'vertical' : 'horizontal'
				}
			];
		});
	});
}

export function readOccupiedVolumes(
	{ space, passport: existing, lattice }: OccupiedSite,
	occupancy: Occupancy,
	siteAddress: string,
	uses: OccupiedVolumeUses = {}
) {
	const byBody = new Map<string, AddressCell[]>();
	for (const [id, body] of occupancy) {
		const cell = space.cell(id);
		if (!cell) throw new RangeError(`Unknown occupied cell ${id}`);
		const previous = byBody.get(body);
		if (previous) previous.push(cell);
		else byBody.set(body, [cell]);
	}
	const volumes = [...byBody].map(([body, cells]) =>
		readVolumeRecord(
			body,
			cells,
			siteAddress,
			Object.hasOwn(uses, body) ? uses[body] : undefined,
			lattice?.datumZ ?? /* Exact arithmetic: neutral datum for an unbound address space. */ 0
		)
	);
	const bodies = Object.fromEntries(
		[...byBody.keys()].map((body) => {
			const previous =
				existing && Object.hasOwn(existing.bodies, body) ? existing.bodies[body] : {};
			return [
				body,
				{ ...previous, volumeAddresses: [...new Set([...(previous.volumeAddresses ?? []), body])] }
			];
		})
	);
	const modules: ModulePassportRegister = {
		...existing,
		version: 'module-passports/1',
		bodies: { ...existing?.bodies, ...bodies }
	};
	return { volumes, faces: readOccupiedSharedFaces(space, occupancy), modules };
}
