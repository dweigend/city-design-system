import type { Result } from '../../core/dataflow';
import { isFiniteVector, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { CityLattice, LatticeSolid } from '../city-volume';
import type {
	AddressCell,
	AddressSpace,
	AddressSpaceResult,
	CellRef,
	FacePatch,
	SolidProvenance
} from './types';
import { readFaceGeometry, type ProjectionAxis } from './loop';
import { createShellReader } from './shell';
import { sumVolumeDeterminants } from './volume';

type Face = {
	cell: CellRef;
	vertices: readonly string[];
	axis: ProjectionAxis;
	across: CellRef | null;
	canonical?: Face;
};
type PendingCell = Omit<AddressCell, 'faces'> & { faces: readonly Face[] };
type Incidences = Map<string, Incidence>;
type Incidence = { first: Face; second?: Face; reversed?: boolean; invalid?: boolean };
type Fault = Extract<AddressSpaceResult, { ok: false }>['code'];
type Joint = CityLattice['nodes'][number] & { index: number };
type Joints = ReadonlyMap<string, Joint>;

const fail = (code: Fault, message: string) => ({ ok: false, code, message }) as const;
const uniqueIds = (ids: readonly string[]) =>
	ids.length > 0 &&
	ids.every((id) => typeof id === 'string' && id.length > 0) &&
	new Set(ids).size === ids.length;

function opposite(a: readonly string[], b: readonly string[]) {
	const start = b.indexOf(a[0]);
	let j = start;
	for (const vertex of a) {
		if (vertex !== b[j]) return false;
		if (--j < 0) j = b.length - 1;
	}
	return true;
}

function faceKey(indices: number[], jointCount: number) {
	indices.sort((a, b) => a - b);
	for (let i = 1; i < indices.length; i++) if (indices[i] === indices[i - 1]) return;
	// Each unsigned UTF-16 code unit can encode one joint ordinal within this space.
	const codeUnitCount = /* Exact arithmetic: 16 bits per code unit. */ 0x10000;
	return jointCount <= codeUnitCount ? String.fromCharCode(...indices) : indices.join(',');
}

function readFace(
	vertices: readonly string[],
	joints: Joints,
	incidences: Incidences,
	cell: string
) {
	if (vertices.length < 3) return;
	const loop: Vec3[] = [];
	const indices: number[] = [];
	for (const id of vertices) {
		const joint = joints.get(id);
		if (!joint) return;
		loop.push(joint.position);
		indices.push(joint.index);
	}
	const key = faceKey(indices, joints.size);
	if (key === undefined) return;
	const incidence = incidences.get(key);
	const first = incidence?.first;
	const reversed = first !== undefined && opposite(first.vertices, vertices);
	// A cyclic reversal is simple in the same projection. Keep the oriented normal
	// and triangulation checks for both faces, including nonplanar input.
	const geometry = readFaceGeometry(vertices, loop, {
		validatedProjection: reversed ? first.axis : undefined,
		docking: false
	});
	if (!geometry) return;
	const face: Face = {
		cell,
		vertices: Object.freeze([...vertices]),
		axis: geometry.axis,
		across: null
	};
	if (!incidence) incidences.set(key, { first: face });
	else if (incidence.second || incidence.first.cell === cell) incidence.invalid = true;
	else {
		incidence.second = face;
		incidence.reversed = reversed;
	}
	return { face, loop, triangles: geometry.triangles };
}

function readPatches(
	solid: LatticeSolid,
	joints: Joints,
	incidences: Incidences,
	readShellFault: ReturnType<typeof createShellReader>
): Result<Face[], Fault> {
	const { id, faces } = solid;
	const fault = readShellFault(faces);
	if (fault === 'open-solid') return fail(fault, `Solid ${id} does not have a closed boundary`);
	if (fault === 'disconnected-shell')
		return fail(fault, `Solid ${id} has more than one boundary shell`);
	const geometry = [];
	const patches = [];
	for (const vertices of faces) {
		const face = readFace(vertices, joints, incidences, id);
		if (!face) return fail('invalid-face', `Invalid loop on solid ${id}`);
		geometry.push(face);
		patches.push(face.face);
	}
	const determinantSum = sumVolumeDeterminants(geometry);
	if (!Number.isFinite(determinantSum) || determinantSum <= 0)
		return fail('face-winding', `Solid ${id} must have positive outward volume`);
	return { ok: true, value: patches };
}

function matchesSource(
	source: NonNullable<ReturnType<SolidProvenance['get']>>,
	touched: readonly string[],
	plans: ReadonlySet<string>
) {
	return (
		uniqueIds(source.planCells) &&
		uniqueIds(source.parcels) &&
		source.planCells.length === touched.length &&
		source.planCells.every((plan) => plans.has(plan) && touched.includes(plan))
	);
}

function readCells(
	lattice: CityLattice,
	joints: Joints,
	provenance: SolidProvenance,
	incidences: Incidences
): Result<PendingCell[], Fault> {
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const plans = new Set(lattice.cells.map(({ planCellId }) => planCellId));
	const pending: PendingCell[] = [];
	const readShellFault = createShellReader(joints);
	for (const solid of lattice.solids) {
		const { id, bay, faces } = solid;
		const owner = bays.get(bay);
		if (!owner || !Number.isInteger(owner.level))
			return fail('invalid-lattice', `Invalid bay of solid ${id}`);
		const source = provenance.get(id);
		if (!source || !matchesSource(source, solid.planCells ?? [owner.planCellId], plans))
			return fail('invalid-provenance', `Invalid provenance of solid ${id}`);
		const patches = readPatches(solid, joints, incidences, readShellFault);
		if (!patches.ok) return patches;
		const used = new Set<string>();
		for (const face of faces) for (const key of face) used.add(key);
		const ids = Object.freeze([...used].sort());
		pending.push({
			id,
			bay,
			level: owner.level,
			depth: Math.max(0, -owner.level),
			joints: ids,
			planCells: Object.freeze([...source.planCells]),
			parcels: Object.freeze([...source.parcels]),
			groundJoints: Object.freeze(
				ids.filter((key) => {
					const joint = required(joints.get(key), 'solid joint');
					return joint.groundContact || joint.foundationFoot;
				})
			),
			faces: patches.value
		});
	}
	return { ok: true, value: pending };
}

const faceId = ({ vertices }: Face) => JSON.stringify(vertices.toSorted());

function pairFaces(incidences: Incidences): Result<undefined, Fault> {
	for (const { first, invalid } of incidences.values())
		if (invalid) return fail('non-manifold-face', `Invalid face incidence for ${faceId(first)}`);
	for (const { first, second, reversed } of incidences.values()) {
		if (!second) continue;
		if (!reversed)
			return fail('face-winding', `Shared face ${faceId(first)} must have opposite cyclic winding`);
		first.across = second.cell;
		second.across = first.cell;
		second.canonical = first;
	}
	return { ok: true, value: undefined };
}

function readGeometry({ vertices, axis }: Face, joints: Joints) {
	const loop = vertices.map((id) => required(joints.get(id), 'known face joint').position);
	return {
		loop,
		...required(
			readFaceGeometry(vertices, loop, { validatedProjection: axis }),
			'validated face geometry'
		)
	};
}

function publishFace(face: Face, joints: Joints): FacePatch {
	const { normal, loop, triangles, dockable } = readGeometry(face, joints);
	const canonical = face.canonical && readGeometry(face.canonical, joints);
	const vertices = face.vertices;
	const source = face.canonical?.vertices ?? vertices;
	return Object.freeze({
		id: faceId(face),
		vertices,
		loop: Object.freeze(loop),
		normal: Object.freeze(normal),
		triangles: Object.freeze(
			canonical
				? canonical.triangles.map(([p, q, r]) =>
						Object.freeze([source[p], source[r], source[q]] as const)
					)
				: triangles.map(([p, q, r]) => Object.freeze([source[p], source[q], source[r]] as const))
		),
		dockable: canonical?.dockable ?? dockable,
		across: face.across
	});
}

const cellNeighbors = new WeakMap<AddressCell, () => readonly CellRef[]>();
const resolvedSpaces = new WeakSet<AddressSpace>();

/** Returns topology directly for freshly addressed cells, before their face geometry is read. */
export function readCellNeighbors(space: AddressSpace, id: CellRef): readonly CellRef[] {
	if (resolvedSpaces.has(space)) {
		const cell = space.cell(id);
		const neighbors = cell && cellNeighbors.get(cell);
		if (neighbors) return neighbors();
	}
	const unique = new Set<CellRef>();
	for (const { across } of space.boundary(id)) if (across !== null) unique.add(across);
	return [...unique];
}

function publishCell(cell: PendingCell, joints: Joints): AddressCell {
	const { id, bay, level, depth, planCells, parcels, groundJoints, faces } = cell;
	let patches: readonly FacePatch[] | undefined;
	const published = Object.freeze({
		id,
		bay,
		level,
		depth,
		joints: cell.joints,
		planCells,
		parcels,
		groundJoints,
		// All boundaries have already been validated and paired. Build the public geometry
		// only when a consumer reads it, using the same ordered rings and frozen coordinates.
		get faces() {
			return (patches ??= Object.freeze(faces.map((face) => publishFace(face, joints))));
		}
	});
	let neighbors: readonly CellRef[] | undefined;
	cellNeighbors.set(published, () => {
		if (neighbors) return neighbors;
		const unique = new Set<CellRef>();
		for (const { across } of faces) if (across !== null) unique.add(across);
		return (neighbors = Object.freeze([...unique]));
	});
	return published;
}

export function restoreAddressSpace(cells: readonly AddressCell[]): AddressSpace {
	const byId = new Map<string, AddressCell>();
	const byBay = new Map<string, AddressCell[]>();
	for (const cell of cells) {
		byId.set(cell.id, cell);
		const group = byBay.get(cell.bay);
		if (group) group.push(cell);
		else byBay.set(cell.bay, [cell]);
	}
	for (const group of byBay.values()) Object.freeze(group);
	const empty = Object.freeze([]);
	const space = Object.freeze({
		cells,
		cell: (id: CellRef) => byId.get(id),
		boundary: (id: CellRef) => byId.get(id)?.faces ?? empty,
		bayCells: (bay: string) => byBay.get(bay) ?? empty
	});
	resolvedSpaces.add(space);
	return space;
}

export function readAddressSpace(
	lattice: CityLattice,
	provenance: SolidProvenance
): AddressSpaceResult {
	const invalidLattice = () =>
		fail('invalid-lattice', 'Expected unique lattice addresses and finite joint positions');
	if (
		!lattice.nodes.length ||
		!uniqueIds(lattice.cells.map(({ id }) => id)) ||
		!uniqueIds(lattice.solids.map(({ id }) => id))
	)
		return invalidLattice();
	const joints = new Map<string, Joint>();
	for (const { id, position, groundContact, foundationFoot } of lattice.nodes) {
		if (typeof id !== 'string' || id.length === 0 || joints.has(id) || !isFiniteVector(position, 3))
			return invalidLattice();
		joints.set(id, {
			id,
			index: joints.size,
			position: Object.freeze([...position] as Vec3),
			...(groundContact && { groundContact }),
			...(foundationFoot && { foundationFoot })
		});
	}
	if (provenance.size !== lattice.solids.length)
		return fail('invalid-provenance', 'Expected provenance for exactly the addressed solids');
	const incidences: Incidences = new Map();
	const pending = readCells(lattice, joints, provenance, incidences);
	if (!pending.ok) return pending;
	const patches = pairFaces(incidences);
	if (!patches.ok) return patches;
	const cells = Object.freeze(pending.value.map((cell) => publishCell(cell, joints)));
	return { ok: true, value: restoreAddressSpace(cells) };
}
