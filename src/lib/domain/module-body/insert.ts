import { defaults } from '../../../config/module-body';
import {
	bounds,
	crossProduct,
	displacement,
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	scaled,
	sum,
	unitVector,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { moveObjectPort, readPortPoint, type PortFrame } from '../../core/object';
import { encodeKey } from '../../core/ref';
import { readFacing, type BodyPatch, type ModuleBody, type ModulePort } from './body';
import type { BodyFaceRef, BodyInsertParameters, CutPortRecord } from './body-model';
import {
	axes,
	boxRings,
	epsilon,
	intersects,
	planeAt,
	planeAxes,
	readBox,
	subtract,
	xyz,
	type BoxFace
} from './insert-box';
import { readBoxSurface, type BoxMaterial, type SinkFace } from './insert-surface';
import {
	readBodyFramePoint,
	rotateBodyDirection,
	worldBodyFrame,
	type ResolvedBodyFrame
} from './local-frame';

/** Current cut material, in the coordinates of the named shared frame. */
export type SinkMaterial = BoxMaterial & Readonly<{ frame: ResolvedBodyFrame }>;

/** Guest pose, host replacements, and face and port provenance for one atomic operation. */
export type SinkInsertion = Readonly<{
	bodies: readonly ModuleBody[];
	materials: readonly SinkMaterial[];
	cutPorts: readonly CutPortRecord[];
	entryFaces: readonly Readonly<{ face: BodyFaceRef; outerM: readonly Vec3[] }>[];
	envelopes: readonly SinkSolid[];
}>;

/** One convex portion of a box or a cut box, in world metres. */
export type SinkSolid = Readonly<{ body: string; facesM: readonly (readonly Vec3[])[] }>;

const same = (a: number, b: number) => Math.abs(a - b) <= epsilon;
const depthAxis = /* Exact arithmetic: the guest's leading axis is local X. */ 0;
const upAxis = /* Exact arithmetic: local up is Z. */ 2;
const midpoint = /* Exact arithmetic: midpoint weight. */ 0.5;
const localPoint = (frame: ResolvedBodyFrame, point: Vec3) =>
	rotateBodyDirection(displacement(frame.originM, point), -frame.yawRad);

function material(body: ModuleBody, frame: ResolvedBodyFrame): SinkMaterial {
	return {
		id: body.id,
		frame,
		cuts: [],
		...readBox(
			body.patches,
			(point) => localPoint(frame, point),
			(normal) => rotateBodyDirection(normal, -frame.yawRad)
		)
	};
}

export function isBoxInsertionBody(body: ModuleBody, frame: ResolvedBodyFrame) {
	if (body.physical) return false;
	try {
		material(body, frame);
		return true;
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return false;
	}
}

function poseGuest(guest: SinkMaterial, face: BoxFace, depth: number): PortFrame {
	const { axis, side } = face;
	const x = xyz((i) => (i === axis ? -side : 0));
	const z =
		axis === upAxis
			? crossProduct(
					scaled(x, /* Exact arithmetic: the host normal opposes the guest axis. */ -1),
					unitVector(displacement(face.ring[0], face.ring[1]))
				)
			: xyz((i) => (i === upAxis ? 1 : 0));
	const y = crossProduct(z, x);
	const frame = { u: x, v: y, normal: z };
	const entry = xyz((i) => (face.bounds.min[i] + face.bounds.max[i]) * midpoint);
	const lead = xyz((i) =>
		i === depthAxis ? guest.box.max[i] : (guest.box.min[i] + guest.box.max[i]) * midpoint
	);
	const origin = displacement(
		readPortPoint({ ...frame, origin: scaled(z, lead[upAxis]) }, [lead[0], lead[1]]),
		sum(entry, scaled(x, depth))
	);
	if (depth >= guest.box.max[0] - guest.box.min[0] - epsilon)
		throw new RangeError('Sink guest must extend outside the entry face');
	return { ...frame, origin };
}

function moveGuest(
	body: ModuleBody,
	source: ResolvedBodyFrame,
	target: ResolvedBodyFrame,
	pose: PortFrame
): ModuleBody {
	const vector = ([x, y, z]: Vec3) =>
		rotateBodyDirection(
			sum(scaled(pose.u, x), sum(scaled(pose.v, y), scaled(pose.normal, z))),
			target.yawRad
		);
	const moveVector = (direction: Vec3) => vector(rotateBodyDirection(direction, -source.yawRad));
	const movePoint = (point: Vec3) =>
		sum(readBodyFramePoint(target, pose.origin), vector(localPoint(source, point)));
	const [xAxis, yAxis, zAxis] = axes;
	const basis = (axis: number) => xyz((i) => Number(axis === i));
	const transform: PortFrame = {
		origin: movePoint(worldBodyFrame.originM),
		u: moveVector(basis(xAxis)),
		v: moveVector(basis(yAxis)),
		normal: moveVector(basis(zAxis))
	};
	return {
		...body,
		inserted: true,
		patches: body.patches.map((patch) => ({
			...patch,
			normal: moveVector(patch.normal),
			inset: patch.inset.map(movePoint)
		})),
		ports: body.ports.map((port) => {
			const posed = moveObjectPort(port, transform);
			return { ...posed, role: { ...posed.role, facing: readFacing(posed.frame.normal) } };
		})
	};
}

function appendCut(
	host: SinkMaterial,
	entry: BoxFace,
	guest: Bounds3,
	clearance: number,
	id: string
): SinkMaterial {
	const { axis, side } = entry;
	const entryAt = planeAt(host.box, axis, side);
	if (side * (planeAt(guest, axis, side) - entryAt) <= epsilon)
		throw new RangeError(`Guest does not enter host ${host.id} from its named face`);
	const back = planeAt(guest, axis, side > 0 ? -1 : 1);
	if (
		side * (entryAt - back) <= epsilon ||
		side * (back - planeAt(host.box, axis, side > 0 ? -1 : 1)) < defaults.sinkMinimumWebM
	)
		throw new RangeError(`Sink needs a back wall in host ${host.id}`);
	if (
		!axes.every(
			(i) =>
				i === axis ||
				Math.min(entry.bounds.max[i], guest.max[i]) - Math.max(entry.bounds.min[i], guest.min[i]) >
					epsilon
		)
	)
		throw new RangeError(`Guest misses the named face of host ${host.id}`);
	const box = {
		min: xyz((i) => guest.min[i] - (i === axis ? 0 : clearance)),
		max: xyz((i) => guest.max[i] + (i === axis ? 0 : clearance))
	};
	if (host.cuts.some((cut) => intersects(cut.box, box)))
		throw new RangeError(`Sink intersects an existing pocket in host ${host.id}`);
	return { ...host, cuts: [...host.cuts, { id, entry, box }] };
}

function resolveEntry(host: SinkMaterial, ref: BodyFaceRef) {
	const survivor = host.cuts.length
		? readBoxSurface(host).find(({ id, role }) => id.face === ref.face && role === 'exterior')
		: undefined;
	const original = host.faces.find(({ patch }) => patch.id === (survivor?.source.face ?? ref.face));
	if (!original || (host.cuts.length && !survivor))
		throw new RangeError(`Unresolved exterior face ${host.id}/${ref.face}`);
	if (!survivor) return original;
	const extent = bounds(survivor.outerM);
	if (!extent) throw new RangeError('Entry face has no extent');
	return { ...original, bounds: extent, ring: survivor.outerM };
}

function readFaceWorld(face: SinkFace, frame: ResolvedBodyFrame): SinkFace {
	const point = (coordinate: Vec3) => readBodyFramePoint(frame, coordinate);
	return {
		...face,
		outerM: face.outerM.map(point),
		holesM: face.holesM.map((hole) => hole.map(point)),
		trianglesM: face.trianglesM.map(([a, b, c]) => [point(a), point(b), point(c)])
	};
}

function exposedFaces(material: SinkMaterial, all: readonly SinkMaterial[]) {
	const neighbors = all.filter(
		(peer) =>
			peer.id !== material.id &&
			peer.frame.frame === material.frame.frame &&
			axes.every(
				(i) =>
					Math.min(peer.box.max[i], material.box.max[i]) + epsilon >=
					Math.max(peer.box.min[i], material.box.min[i])
			)
	);
	return readBoxSurface(material, neighbors);
}

/** Resolves material boundaries in world metres, omitting contacts within a shared frame. */
export function readSinkFaces(
	material: SinkMaterial,
	all: readonly SinkMaterial[]
): readonly Omit<SinkFace, 'trianglesM'>[] {
	const world = (point: Vec3) => readBodyFramePoint(material.frame, point);
	return exposedFaces(material, all).map(({ id, source, cut, role, outerM, holesM }) => ({
		id,
		source,
		cut,
		role,
		outerM: outerM.map(world),
		holesM: holesM.map((hole) => hole.map(world))
	}));
}

/** Resolves closed measurement pieces from the original box and its ordered cut volumes. */
export function readSinkSolids(material: SinkMaterial): readonly SinkSolid[] {
	const { cuts, box, id, frame } = material;
	return cuts
		.reduce<Bounds3[]>((pieces, cut) => pieces.flatMap((part) => subtract(part, cut.box)), [box])
		.map((part) => ({
			body: id,
			facesM: boxRings(part).map((ring) => ring.map((point) => readBodyFramePoint(frame, point)))
		}));
}

function distanceToRing(point: Vec2, ring: readonly Vec2[]) {
	return Math.min(
		...ring.map((a, i) => measurePointSegmentDistance(point, a, ring[(i + 1) % ring.length]))
	);
}

function onFace(point: Vec2, outer: readonly Vec2[], holes: readonly (readonly Vec2[])[]) {
	return (
		(isPointInsideSimpleRing(point, outer) || distanceToRing(point, outer) <= epsilon) &&
		holes.every(
			(hole) => !isPointInsideSimpleRing(point, hole) || distanceToRing(point, hole) <= epsilon
		)
	);
}

function portFits(port: ModulePort, face: SinkFace, frame: ResolvedBodyFrame, original: BoxFace) {
	const { axis, side } = original;
	const [u, v] = planeAxes(axis, side);
	const points = port.aperture.map((point) => localPoint(frame, readPortPoint(port.frame, point)));
	if (points.some((point) => !same(point[axis], original.ring[0][axis]))) return false;
	const uv = (point: Vec3): Vec2 => [point[u], point[v]];
	const outer = face.outerM.map(uv);
	const holes = face.holesM.map((hole) => hole.map(uv));
	const aperture = points.map(uv);
	const boundaries = [outer, ...holes];
	const clearance = port.clearanceM ?? defaults.sinkPortClearanceM;
	if (
		holes.some(
			(hole) =>
				hole.some((point) => isPointInsideSimpleRing(point, aperture)) ||
				hole.every((point) => distanceToRing(point, aperture) <= epsilon)
		)
	)
		return false;
	for (const [i, start] of aperture.entries()) {
		const end = aperture[(i + 1) % aperture.length];
		const cuts = /* Exact arithmetic: endpoints of a unit segment. */ [0, 1];
		for (const ring of boundaries) {
			for (const point of ring) {
				if (
					clearance > epsilon &&
					measurePointSegmentDistance(point, start, end) + epsilon < clearance
				)
					return false;
				for (const j of /* Exact arithmetic: UV components. */ [0, 1] as const) {
					const t = (point[j] - start[j]) / (end[j] - start[j]);
					if (t > 0 && t < 1) cuts.push(t);
				}
			}
			if (clearance > epsilon && distanceToRing(start, ring) + epsilon < clearance) return false;
		}
		cuts.sort((a, b) => a - b);
		for (const [index, t] of cuts.entries()) {
			const at = (t + (cuts[index + 1] ?? t)) * midpoint;
			if (
				!onFace(
					[start[0] + at * (end[0] - start[0]), start[1] + at * (end[1] - start[1])],
					outer,
					holes
				)
			)
				return false;
		}
	}
	return true;
}

function resolvePorts(
	body: ModuleBody,
	resolved: SinkMaterial,
	all: readonly SinkMaterial[],
	id: string
) {
	const faces = exposedFaces(resolved, all);
	const records: CutPortRecord[] = [];
	const ports = body.ports.filter((port) => {
		const original = resolved.faces.find(({ patch }) => patch.id === port.socket);
		if (!original) throw new RangeError(`Unresolved source port ${port.socket}`);
		const sourceFace = { body: body.id, face: original.patch.id };
		const compatible = faces.filter(
			(face) =>
				face.role === 'exterior' &&
				face.source.face === sourceFace.face &&
				portFits(port, face, resolved.frame, original)
		);
		const source = { module: port.owner, socket: port.socket };
		records.push(
			compatible.length === 1
				? { source, sourceFace, cut: id, status: 'kept', face: compatible[0].id }
				: { source, sourceFace, cut: id, status: 'rejected' }
		);
		return compatible.length === 1;
	});
	return { body: { ...body, ports }, records };
}

function resolveHost(body: ModuleBody, resolved: SinkMaterial): ModuleBody {
	const patches = readBoxSurface(resolved).map((face): BodyPatch => {
		const cut = resolved.cuts.find(({ id }) => id === face.cut);
		const source = resolved.faces.find(({ patch }) => patch.id === face.source.face);
		if (!source) throw new RangeError('Unresolved source face');
		if (face.id.face === source.patch.id) return source.patch;
		const world = readFaceWorld(face, resolved.frame);
		const [a, b, c] = world.outerM;
		const vector = crossProduct(displacement(a, b), displacement(b, c));
		const normal = scaled(vector, 1 / Math.hypot(...vector));
		const vertices = world.outerM.map((_, i) => encodeKey([face.id.face, String(i)]));
		return {
			...source.patch,
			id: face.id.face,
			vertices,
			triangles: [],
			across: cut && face.role === 'pocket' ? null : source.patch.across,
			normal,
			inset: world.outerM,
			holes: world.holesM,
			trianglesM: world.trianglesM,
			dockable: false
		};
	});
	return { ...body, patches, carved: true };
}

/** Resolves remnant faces and the surviving apertures of a cut host. */
export function readCutHost(
	body: ModuleBody,
	material: SinkMaterial,
	surroundings: readonly SinkMaterial[],
	cut: string
) {
	return resolvePorts(resolveHost(body, material), material, surroundings, cut);
}

/** Places one rectangular guest once and carves every named box host in an immutable transaction.
 * Metres are resolved in the host frame. The box hosts become the bodies the guest may bear on
 * through its pocket floors. In pierce mode they anchor the guest exactly as in sink mode; the
 * shell cuts follow separately (buildPiercedShell). The operation rejects invalid geometry. */
export function buildSinkInsertion(
	guest: ModuleBody,
	hosts: readonly Readonly<{ body: ModuleBody; frame: ResolvedBodyFrame; face: BodyFaceRef }>[],
	face: BodyFaceRef,
	depthM: number,
	options: Pick<BodyInsertParameters, 'clearanceM' | 'mode'> &
		Readonly<{ cut: string; guestFrame?: ResolvedBodyFrame; previous?: readonly SinkMaterial[] }>
): SinkInsertion {
	const { clearanceM, mode, cut, guestFrame = worldBodyFrame, previous = [] } = options;
	if (mode !== 'sink' && mode !== 'pierce')
		throw new RangeError(`Unknown insertion mode ${String(mode)}`);
	if (
		!Number.isFinite(depthM) ||
		depthM <= epsilon ||
		!Number.isFinite(clearanceM) ||
		clearanceM < 0
	)
		throw new RangeError('Sink depth must be positive and clearance nonnegative, in metres');
	const primary = hosts[0];
	if (
		!primary ||
		primary.body.id !== face.body ||
		primary.face.face !== face.face ||
		new Set(hosts.map(({ body }) => body.id)).size !== hosts.length ||
		hosts.some(
			({ body, frame, face }) =>
				body.id === guest.id || body.id !== face.body || frame.frame !== primary.frame.frame
		) ||
		previous.some(({ id }) => id === guest.id)
	)
		throw new RangeError('Sink needs distinct hosts with a shared frame and an uninserted guest');
	const originals = hosts.map(({ body, frame, face }) => {
		const box = previous.find(({ id }) => id === body.id) ?? material(body, frame);
		return { box, entry: resolveEntry(box, face), face };
	});
	const first = originals[0].entry;
	const pose = poseGuest(material(guest, guestFrame), first, depthM);
	const placed: ModuleBody = {
		...moveGuest(guest, guestFrame, primary.frame, pose),
		insertHosts: hosts.map(({ body }) => body.id)
	};
	const placedBox = { ...material(placed, primary.frame), authoredBy: cut };
	const replacements = originals.map(({ box, entry }) =>
		appendCut(box, entry, placedBox.box, clearanceM, cut)
	);
	const materials = [...replacements, placedBox];
	const replaced = new Set(materials.map(({ id }) => id));
	const surroundings = [...previous.filter(({ id }) => !replaced.has(id)), ...materials];
	const resolvedBodies = [
		...replacements.map((host, i) => resolveHost(hosts[i].body, host)),
		placed
	];
	const updates = resolvedBodies.map((body, i) =>
		resolvePorts(body, materials[i], surroundings, cut)
	);
	return {
		bodies: updates.map(({ body }) => body),
		materials,
		cutPorts: updates.flatMap(({ records }) => records),
		entryFaces: originals.map(({ box, entry, face }) => ({
			face,
			outerM: entry.ring.map((point) => readBodyFramePoint(box.frame, point))
		})),
		envelopes: originals.flatMap(({ box }) => readSinkSolids({ ...box, cuts: [] }))
	};
}

/** Tests a posed guest and the carved volumes against a nonparticipant in host coordinates.
 * Rectangular peers are exact. A non-box peer is conservatively bounded. */
export function hasSinkCrossing(
	material: SinkMaterial,
	body: ModuleBody,
	previous?: SinkMaterial,
	cut?: string
): boolean {
	const { frame } = material;
	const posed = (point: Vec3) => localPoint(frame, point);
	const peer = previous?.frame.frame === frame.frame ? previous : undefined;
	const extent = peer?.box ?? bounds(body.patches.flatMap(({ inset }) => inset.map(posed)));
	if (!extent) return false;
	const solids = peer?.cuts.reduce<Bounds3[]>(
		(pieces, { box }) => pieces.flatMap((part) => subtract(part, box)),
		[extent]
	) ?? [extent];
	const volumes = cut
		? material.cuts
				.filter(({ id }) => id === cut)
				.map(({ box }) => ({
					min: xyz((i) => Math.max(box.min[i], material.box.min[i])),
					max: xyz((i) => Math.min(box.max[i], material.box.max[i]))
				}))
		: [material.box];
	return volumes.some((volume) => solids.some((solid) => intersects(volume, solid)));
}

/** Cuts a rectangular entrance recess into a resolved side aperture. Already-cut material
 * retains its ordered cut history; overlapping cuts or an insufficient wall are rejected. */
export function clipBodyLanding(
	body: ModuleBody,
	frame: ResolvedBodyFrame,
	socket: string,
	id: string,
	rim: readonly Vec3[],
	previous?: SinkMaterial
) {
	const host = previous ?? material(body, frame);
	const entry = host.faces.find(({ patch }) => patch.id === socket);
	if (!entry || readFacing(entry.patch.normal) !== 'side')
		throw new RangeError(`Span landing needs a box wall on ${body.id}`);
	const { axis, side } = entry;
	const at = planeAt(host.box, axis, side);
	const localRim = rim.map((point) => localPoint(host.frame, point));
	const opening = bounds(localRim);
	const margin = defaults.spanLandingMarginM;
	if (
		!opening ||
		localRim.some((point) => !same(point[axis], at)) ||
		!axes.every(
			(i) =>
				i === axis ||
				(opening.min[i] >= entry.bounds.min[i] + margin &&
					opening.max[i] <= entry.bounds.max[i] - margin)
		)
	)
		throw new RangeError(`Span entrance misses its host wall margins on ${body.id}`);
	const normal = xyz((i) => (i === axis ? side : 0));
	const cut = bounds(
		localRim.flatMap((point) => [
			sum(point, scaled(normal, margin)),
			sum(point, scaled(normal, -defaults.spanLandingDepthM))
		])
	);
	if (!cut) throw new RangeError('Span entrance has no cut volume');
	return appendCut(
		host,
		entry,
		cut,
		/* Exact arithmetic: the rim sets the cut with zero padding. */ 0,
		id
	);
}
