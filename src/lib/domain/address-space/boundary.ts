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
import { readFaceGeometry } from './loop';
import { readShellFault } from './shell';
import { sumVolumeDeterminants } from './volume';

type Face = Omit<FacePatch, 'across'>;
type PendingCell = Omit<AddressCell, 'faces'> & { faces: readonly Face[] };
type FaceOwner = { cell: CellRef; face: Face };
type Fault = Extract<AddressSpaceResult, { ok: false }>['code'];
type Joints = ReadonlyMap<string, CityLattice['nodes'][number]>;

const fail = (code: Fault, message: string) => ({ ok: false, code, message }) as const;
const uniqueIds = (ids: readonly string[]) =>
	ids.length > 0 &&
	ids.every((id) => typeof id === 'string' && id.length > 0) &&
	new Set(ids).size === ids.length;

function opposite(a: readonly string[], b: readonly string[]) {
	const start = b.indexOf(a[0]);
	return a.every((vertex, i) => vertex === b[(start - i + b.length) % b.length]);
}

function readFace(vertices: readonly string[], joints: Joints): Face | undefined {
	if (vertices.length < 3 || !uniqueIds(vertices)) return undefined;
	const points = vertices.map((key) => joints.get(key)?.position);
	const loop = points.filter((point) => point !== undefined);
	if (loop.length !== vertices.length) return undefined;
	const geometry = readFaceGeometry(vertices, loop);
	if (!geometry) return undefined;
	return {
		id: JSON.stringify(vertices.toSorted()),
		vertices: Object.freeze([...vertices]),
		loop: Object.freeze(loop),
		...geometry
	};
}

function readPatches(solid: LatticeSolid, joints: Joints): Result<readonly Face[], Fault> {
	const { id, faces } = solid;
	const fault = readShellFault(faces);
	if (fault === 'open-solid') return fail(fault, `Solid ${id} does not have a closed boundary`);
	if (fault === 'disconnected-shell')
		return fail(fault, `Solid ${id} has more than one boundary shell`);
	const patches: Face[] = [];
	for (const vertices of faces) {
		const face = readFace(vertices, joints);
		if (!face) return fail('invalid-face', `Invalid loop on solid ${id}`);
		patches.push(face);
	}
	const determinantSum = sumVolumeDeterminants(
		patches,
		(key) => required(joints.get(key), 'known face joint').position
	);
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
	provenance: SolidProvenance
): Result<PendingCell[], Fault> {
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const plans = new Set(lattice.cells.map(({ planCellId }) => planCellId));
	const pending: PendingCell[] = [];
	for (const solid of lattice.solids) {
		const { id, bay, faces } = solid;
		const owner = bays.get(bay);
		if (!owner || !Number.isInteger(owner.level))
			return fail('invalid-lattice', `Invalid bay of solid ${id}`);
		const source = provenance.get(id);
		if (!source || !matchesSource(source, solid.planCells ?? [owner.planCellId], plans))
			return fail('invalid-provenance', `Invalid provenance of solid ${id}`);
		const patches = readPatches(solid, joints);
		if (!patches.ok) return patches;
		const ids = Object.freeze([...new Set(faces.flat())].sort());
		pending.push({
			id,
			bay,
			level: owner.level,
			depth: /* Exact arithmetic: above-ground cells have zero bands below ground. */ 0,
			faces: patches.value,
			joints: ids,
			planCells: Object.freeze([...source.planCells]),
			parcels: Object.freeze([...source.parcels]),
			groundJoints: Object.freeze(
				ids.filter((key) => {
					const joint = required(joints.get(key), 'solid joint');
					return joint.groundContact || joint.foundationFoot;
				})
			)
		});
	}
	return { ok: true, value: pending };
}

function invalidIncidence(owners: readonly FaceOwner[]) {
	return owners.length > 2 || (owners.length === 2 && owners[0].cell === owners[1].cell);
}

function pairFaces(cells: readonly PendingCell[]): Result<ReadonlyMap<Face, FacePatch>, Fault> {
	const all = cells.flatMap(({ id, faces }) => faces.map((face) => ({ cell: id, face })));
	const incidences = Map.groupBy(all, ({ face }) => face.id);
	const patches = new Map<Face, FacePatch>();
	for (const [key, owners] of incidences)
		if (invalidIncidence(owners))
			return fail('non-manifold-face', `Invalid face incidence for ${key}`);
	for (const [key, [a, b]] of incidences) {
		if (b && !opposite(a.face.vertices, b.face.vertices))
			return fail('face-winding', `Shared face ${key} must have opposite cyclic winding`);
		patches.set(a.face, Object.freeze({ ...a.face, across: b?.cell ?? null }));
		if (!b) continue;
		const triangles = a.face.triangles.map(([p, q, r]) => Object.freeze([p, r, q] as const));
		patches.set(
			b.face,
			Object.freeze({
				...b.face,
				across: a.cell,
				triangles: Object.freeze(triangles),
				dockable: a.face.dockable
			})
		);
	}
	return { ok: true, value: patches };
}

export function restoreAddressSpace(cells: readonly AddressCell[]): AddressSpace {
	const byId = new Map(cells.map((cell) => [cell.id, cell]));
	const byBay = Map.groupBy(cells, ({ bay }) => bay);
	for (const group of byBay.values()) Object.freeze(group);
	const empty = Object.freeze([]);
	return Object.freeze({
		cells,
		cell: (id: CellRef) => byId.get(id),
		boundary: (id: CellRef) => byId.get(id)?.faces ?? empty,
		bayCells: (bay: string) => byBay.get(bay) ?? empty
	});
}

export function readAddressSpace(
	lattice: CityLattice,
	provenance: SolidProvenance
): AddressSpaceResult {
	const nodes = new Map(lattice.nodes.map((node) => [node.id, node]));
	if (
		!uniqueIds(lattice.nodes.map(({ id }) => id)) ||
		!uniqueIds(lattice.cells.map(({ id }) => id)) ||
		!uniqueIds(lattice.solids.map(({ id }) => id)) ||
		[...nodes.values()].some(({ position }) => !isFiniteVector(position, 3))
	)
		return fail('invalid-lattice', 'Expected unique lattice addresses and finite joint positions');
	if (provenance.size !== lattice.solids.length)
		return fail('invalid-provenance', 'Expected provenance for exactly the addressed solids');
	const joints = new Map(
		[...nodes].map(([id, node]) => [
			id,
			{ ...node, position: Object.freeze([...node.position] as Vec3) }
		])
	);
	const pending = readCells(lattice, joints, provenance);
	if (!pending.ok) return pending;
	const patches = pairFaces(pending.value);
	if (!patches.ok) return patches;
	const cells = Object.freeze(
		pending.value.map(({ faces, ...cell }): AddressCell =>
			Object.freeze({
				...cell,
				faces: Object.freeze(
					faces.map((face) => required(patches.value.get(face), 'addressed face'))
				)
			})
		)
	);
	return { ok: true, value: restoreAddressSpace(cells) };
}
