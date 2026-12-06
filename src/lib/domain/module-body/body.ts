import {
	crossProduct,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createObjectPort, objectPortVersion, type ObjectPort } from '../../core/object';
import { defaults } from '../../../config/module-body';
import { readLoopCenter, readLoopNormal, type CellRef, type FacePatch } from '../address-space';
import { readModuleCells, type Occupancy } from './occupancy';
import type { ModuleSite } from './site';
import type { BodyPlacementParameters } from './placement-types';

/** Where a port faces: a side, the floor or the roof of its body. */
export type PortFacing = 'side' | 'floor' | 'roof';

/** What a module port opens onto: the cell across its face and its facing. */
export type PortRole = Readonly<{ cell: CellRef; across: CellRef | null; facing: PortFacing }>;

export type ModulePort = ObjectPort<PortRole> & Readonly<{ clearanceM?: number }>;

/** Default inset from an address face to its module body, in meters. */
export const moduleInsetM: number = defaults.moduleInsetM;

/** An outer face of a module body: the nominal loop and the resolved surface loop. */
export type BodyPatch = FacePatch &
	Readonly<{
		cell: CellRef;
		inset: readonly Vec3[];
		holes?: readonly (readonly Vec3[])[];
		/** Physical triangles for a remnant whose additional vertices are not nominal cell joints. */
		trianglesM?: readonly (readonly [Vec3, Vec3, Vec3])[];
	}>;

/** One module: its cells, the outer faces of their union and one named port per outer face.
 * Faces between two cells of the module are inside the body and carry no port. */
export type ModuleBody = Readonly<{
	id: string;
	cells: readonly CellRef[];
	patches: readonly BodyPatch[];
	ports: readonly ModulePort[];
	/** Explicit non-identity placement. Legacy bodies retain their original data shape. */
	placement?: BodyPlacementParameters;
	/** A guest physically repositioned by the body-insert operation. */
	inserted?: true;
	/** Box hosts of the insertion, whose pocket floors the guest may bear on. */
	insertHosts?: readonly string[];
	/** Host carrying the physical surfaces of a sink pocket. */
	carved?: true;
}>;

const dimensions = /* Exact arithmetic: matrix axes in three dimensions. */ [0, 1, 2] as const;

const pointKey = (point: Vec2) =>
	point.map((value) => value.toFixed(defaults.pointKeyDecimals)).join(',');

export function readFacing([, , z]: Vec3): PortFacing {
	if (Math.abs(z) <= defaults.sideNormalMaxZ) return 'side';
	return z > 0 ? 'roof' : 'floor';
}

/** Distinct directions among unit normals, by `normalMergeCosine`. */
export function distinct(normals: readonly Vec3[]) {
	const kept: Vec3[] = [];
	for (const normal of normals)
		if (!kept.some((other) => dotProduct(other, normal) >= defaults.normalMergeCosine))
			kept.push(normal);
	return kept;
}

/** Solves Σ n nᵀ d = −inset Σ n for the corner shift d, so every face meeting at the corner
 * moves inward by the inset. Damped where fewer than three directions meet. */
export function cornerShift(
	normals: readonly Vec3[],
	inset: (normal: Vec3) => number = () => moduleInsetM
): Vec3 {
	const a = dimensions.map((row) =>
		dimensions.map(
			(column) =>
				normals.reduce((total, n) => total + n[row] * n[column], 0) +
				(row === column ? defaults.insetRegularization : 0)
		)
	);
	const b = dimensions.map((row) => normals.reduce((total, n) => total - inset(n) * n[row], 0));
	const det = ([r0, r1, r2]: number[][]) =>
		dotProduct([r0[0], r0[1], r0[2]], crossProduct([r1[0], r1[1], r1[2]], [r2[0], r2[1], r2[2]]));
	const whole = det(a);
	const column = (index: number) =>
		det(a.map((row, r) => row.map((value, c) => (c === index ? b[r] : value))));
	const [x, y, z] = dimensions.map((axis) => column(axis) / whole);
	return [x, y, z];
}

/** The outer faces of a set of cells, each inset by `moduleInsetM` along the normals of all
 * outer faces meeting at its corners. */
export function readBodyPatches(site: ModuleSite, cells: readonly CellRef[]): BodyPatch[] {
	const inside = new Set(cells);
	const outer = cells.flatMap((cell) =>
		site.space
			.boundary(cell)
			.filter(({ across }) => across === null || !inside.has(across))
			.map((patch) => ({ ...patch, cell }))
	);
	const normals = new Map<string, Vec3[]>();
	for (const { vertices, normal } of outer)
		for (const vertex of vertices) normals.set(vertex, [...(normals.get(vertex) ?? []), normal]);
	const shifts = new Map(
		[...normals].map(([key, found]) => [key, cornerShift(distinct(found))] as const)
	);
	return outer.map((patch) => ({
		...patch,
		inset: patch.loop.map((point, i) => sum(point, shifts.get(patch.vertices[i]) as Vec3))
	}));
}

/** A right-handed frame on a face: u along its first edge, normal out of the body. */
function faceFrame(loop: readonly Vec3[], normal: Vec3) {
	const origin = readLoopCenter(loop);
	const edge = sum(loop[1], scaled(loop[0], /* Exact arithmetic: subtract the first vertex. */ -1));
	const u = unitVector(sum(edge, scaled(normal, -dotProduct(edge, normal))));
	return { origin, u, v: crossProduct(normal, u), normal };
}

function createPort(module: string, patch: BodyPatch): ModulePort | undefined {
	if (!patch.dockable) return undefined;
	try {
		const frame = faceFrame(patch.inset, patch.normal);
		const aperture = patch.inset
			.map((point): Vec2 => {
				const local = sum(
					point,
					scaled(frame.origin, /* Exact arithmetic: subtract the frame origin. */ -1)
				);
				return [dotProduct(local, frame.u), dotProduct(local, frame.v)];
			})
			.filter((point, i, all) => i === 0 || pointKey(point) !== pointKey(all[i - 1]));
		return createObjectPort({
			version: objectPortVersion,
			owner: module,
			socket: patch.id,
			role: { cell: patch.cell, across: patch.across, facing: readFacing(patch.normal) },
			frame,
			aperture
		});
	} catch {
		return undefined;
	}
}

function hasArea(loop: readonly Vec3[]) {
	try {
		return readLoopNormal(loop).every(Number.isFinite);
	} catch {
		return false;
	}
}

/** Every module body of the occupancy, in module ID order. */
export function readModuleBodies(site: ModuleSite, occupancy: Occupancy): readonly ModuleBody[] {
	return [...readModuleCells(site, occupancy)].map(([id, cells]) => {
		const patches = readBodyPatches(site, cells).filter(({ inset }) => hasArea(inset));
		const ports = readPorts({ id, patches });
		return { id, cells, patches, ports };
	});
}

/** Reads the physical triangles of an original face or a carved remnant, in world metres. */
export function readBodyPatchTriangles({ trianglesM, triangles, vertices, inset }: BodyPatch) {
	return (
		trianglesM ??
		triangles.map(
			([a, b, c]) =>
				[
					inset[vertices.indexOf(a)],
					inset[vertices.indexOf(b)],
					inset[vertices.indexOf(c)]
				] as const
		)
	);
}

type PortOwner = Pick<ModuleBody, 'id' | 'patches'>;

/** Defines a port only on an exposed dockable socket of the supplied body. */
function definePort(body: PortOwner, socket: string): ModulePort | undefined {
	const patch = body.patches.find(({ id }) => id === socket);
	return patch && hasArea(patch.inset) ? createPort(body.id, patch) : undefined;
}

/** Defines an owner-bound aperture on an exposed body patch. */
export const modulePorts = Object.freeze({ definePort });

/** Defines the ports of exposed body faces in patch order. */
export function readPorts({ id, patches }: PortOwner): readonly ModulePort[] {
	return patches.flatMap((patch) => createPort(id, patch) ?? []);
}

/** Port lookup by module ID and socket. */
export function readPortIndex(bodies: readonly ModuleBody[]) {
	const ports = new Map<string, ModulePort>();
	for (const body of bodies)
		for (const port of body.ports) ports.set(readPortKey(readPortRef(port)), port);
	return ports;
}

/** A port address: its module ID and its socket, the face key. */
export type PortRef = Readonly<{ module: string; socket: string }>;

export const readPortKey = ({ module, socket }: PortRef) => JSON.stringify([module, socket]);
export const readPortRef = ({ owner, socket }: ModulePort): PortRef => ({ module: owner, socket });

/** Whether physical geometry can differ from the nominal occupied slots. */
export function isAlteredBody(body: ModuleBody): boolean {
	return Boolean(body.placement || body.inserted || body.carved);
}
