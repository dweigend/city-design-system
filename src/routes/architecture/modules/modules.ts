import {
	crossProduct,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../../lib/core/geometry';
import { createObjectPort, objectPortVersion, type ObjectPort } from '../../../lib/core/object';
import { defaults } from '../../../config/module-study';
import {
	readLoopCenter,
	readLoopNormal,
	type CellRef,
	type FacePatch
} from '../../../lib/domain/address-space';
import { readModuleCells, type Occupancy } from './occupancy';
import type { Site } from './study-site';

/** Where a port faces: a side, the floor or the roof of its body. */
export type PortFacing = 'side' | 'floor' | 'roof';

/** What a module port opens onto: the cell across its face and its facing. */
export type PortRole = Readonly<{ cell: CellRef; across: CellRef | null; facing: PortFacing }>;

/** An outer face of a module body: the cell face and the inset loop the body shows. */
export type BodyPatch = FacePatch & Readonly<{ cell: CellRef; inset: readonly Vec3[] }>;

/** One module: its cells, the outer faces of their union and one named port per outer face.
 * Faces between two cells of the module are inside the body and carry no port. */
export type ModuleBody = Readonly<{
	id: string;
	cells: readonly CellRef[];
	patches: readonly BodyPatch[];
	ports: readonly ObjectPort<PortRole>[];
}>;

const pointKey = (point: Vec3) =>
	point.map((value) => value.toFixed(defaults.pointKeyDecimals)).join(',');

export function readFacing([, , z]: Vec3): PortFacing {
	if (Math.abs(z) <= defaults.sideNormalMaxZ) return 'side';
	return z > 0 ? 'roof' : 'floor';
}

/** Distinct directions among unit normals, by `normalMergeCosine`. */
function distinct(normals: readonly Vec3[]) {
	const kept: Vec3[] = [];
	for (const normal of normals)
		if (!kept.some((other) => dotProduct(other, normal) >= defaults.normalMergeCosine))
			kept.push(normal);
	return kept;
}

/** Solves Σ n nᵀ d = −inset Σ n for the corner shift d, so every face meeting at the corner
 * moves inward by the inset. Damped where fewer than three directions meet. */
function cornerShift(normals: readonly Vec3[]): Vec3 {
	const a = [0, 1, 2].map((row) =>
		[0, 1, 2].map(
			(column) =>
				normals.reduce((total, n) => total + n[row] * n[column], 0) +
				(row === column ? defaults.insetRegularization : 0)
		)
	);
	const b = [0, 1, 2].map((row) =>
		normals.reduce((total, n) => total - defaults.moduleInsetM * n[row], 0)
	);
	const det = ([r0, r1, r2]: number[][]) =>
		dotProduct([r0[0], r0[1], r0[2]], crossProduct([r1[0], r1[1], r1[2]], [r2[0], r2[1], r2[2]]));
	const whole = det(a);
	const column = (index: number) =>
		det(a.map((row, r) => row.map((value, c) => (c === index ? b[r] : value))));
	return [column(0) / whole, column(1) / whole, column(2) / whole];
}

/** The outer faces of a set of cells, each inset by `moduleInsetM` along the normals of all
 * outer faces meeting at its corners. */
export function readBodyPatches(site: Site, cells: readonly CellRef[]): BodyPatch[] {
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
	const edge = sum(loop[1], scaled(loop[0], -1));
	const u = unitVector(sum(edge, scaled(normal, -dotProduct(edge, normal))));
	return { origin, u, v: crossProduct(normal, u), normal };
}

function readPort(module: string, patch: BodyPatch): ObjectPort<PortRole> | undefined {
	if (!patch.dockable) return undefined;
	const frame = faceFrame(patch.inset, patch.normal);
	const aperture = patch.inset
		.map((point): Vec2 => {
			const local = sum(point, scaled(frame.origin, -1));
			return [dotProduct(local, frame.u), dotProduct(local, frame.v)];
		})
		.filter((point, i, all) => i === 0 || pointKey([...point, 0]) !== pointKey([...all[i - 1], 0]));
	try {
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
export function readModuleBodies(site: Site, occupancy: Occupancy): readonly ModuleBody[] {
	return [...readModuleCells(site, occupancy)].map(([id, cells]) => {
		const patches = readBodyPatches(site, cells).filter(({ inset }) => hasArea(inset));
		const ports = patches.flatMap((patch) => readPort(id, patch) ?? []);
		return { id, cells, patches, ports };
	});
}

/** Port lookup by module ID and socket. */
export function indexPorts(bodies: readonly ModuleBody[]) {
	const ports = new Map<string, ObjectPort<PortRole>>();
	for (const body of bodies) for (const port of body.ports) ports.set(portKey(port), port);
	return ports;
}

/** A port address: its module ID and its socket, the face key. */
export type PortRef = Readonly<{ module: string; socket: string }>;

export const portKey = ({ owner, socket }: Pick<ObjectPort<unknown>, 'owner' | 'socket'>) =>
	JSON.stringify([owner, socket]);
export const refKey = ({ module, socket }: PortRef) => JSON.stringify([module, socket]);
export const toRef = ({ owner, socket }: ObjectPort<unknown>): PortRef => ({
	module: owner,
	socket
});
