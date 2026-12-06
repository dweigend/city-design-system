import { defaults } from '../../../config/module-body';
import {
	isPointInsideSimpleRing,
	scaled,
	sum,
	isSegmentIntersection,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { encodeKey } from '../../core/ref';
import { readPortRef, readPorts, type BodyPatch, type ModuleBody, type ModulePort } from './body';
import type { CutPortRecord } from './body-model';
import type { FaceLoops } from './physical-body';
import { faceCoordinates, joinedRingFaces, physicalPatch } from './physical-face';
import { cutGridM, prismIntersects, quantizeCut, readMaterialPlanes } from './prism-material';

export type PrismOpening = Readonly<{
	id: string;
	face: string;
	socket: string;
	rimM: readonly Vec3[];
}>;

export function quantizedProjection(face: BodyPatch) {
	const project = faceCoordinates(face.inset, face.normal);
	return (ring: readonly Vec3[]) =>
		ring.map((point) => project(point).map(quantizeCut) as unknown as Vec2);
}

function missesHole(aperture: readonly Vec2[], hole: readonly Vec2[], clearance: number) {
	const edges = (ring: readonly Vec2[]) =>
		ring.map((a, i) => [a, ring[(i + 1) % ring.length]] as const);
	return (
		!isPointInsideSimpleRing(aperture[0], hole) &&
		!isPointInsideSimpleRing(hole[0], aperture) &&
		edges(aperture).every(([a, b]) =>
			edges(hole).every(
				([c, d]) =>
					!isSegmentIntersection(a, b, c, d) &&
					Math.min(measurePointSegmentDistance(a, c, d), measurePointSegmentDistance(c, a, b)) >=
						clearance
			)
		)
	);
}

export function survivingPorts(
	body: ModuleBody,
	replacements: ReadonlyMap<BodyPatch, BodyPatch>,
	operation: string
) {
	const records: CutPortRecord[] = [];
	const ports = body.ports.filter((port) => {
		const entry = [...replacements].find(
			([patch]) => port.socket === patch.id || port.socket === patch.physical?.source
		);
		if (!entry) return true;
		const [before, after] = entry;
		const project = quantizedProjection(before);
		const aperture = project(port.aperture.map((point) => readPortPoint(port.frame, point)));
		const holes = after.holes ?? [];
		const clearance = quantizeCut(port.clearanceM ?? defaults.sinkPortClearanceM);
		const source = readPortRef(port);
		const sourceFace = { body: body.id, face: before.physical?.source ?? before.id };
		const keep = holes.every((hole) => missesHole(aperture, project(hole), clearance));
		records.push(
			keep
				? {
						source,
						sourceFace,
						cut: operation,
						status: 'kept',
						face: { body: body.id, face: after.id }
					}
				: { source, sourceFace, cut: operation, status: 'rejected' }
		);
		return keep;
	});
	return { ports, records };
}

function openingPort(
	body: string,
	patch: BodyPatch,
	ring: readonly Vec3[],
	id: string,
	end: string
) {
	const socket = encodeKey([id, end]);
	const port = readPorts({
		id: body,
		patches: [physicalPatch(socket, ring.toReversed(), [], patch)]
	})[0];
	if (!port) throw new RangeError('Cut opening cannot form a valid port');
	return {
		port,
		opening: {
			id: socket,
			face: patch.physical?.source ?? patch.id,
			socket,
			rimM: ring.toReversed()
		}
	};
}

export function readOpenings(
	body: ModuleBody,
	ends: ReadonlyMap<BodyPatch, readonly Vec3[]>,
	id: string
) {
	const openings: PrismOpening[] = [];
	const ports: ModulePort[] = [];
	for (const [i, [patch, rim]] of [...ends].entries()) {
		const { port, opening } = openingPort(body.id, patch, rim, id, i === 0 ? 'entry' : 'exit');
		openings.push(opening);
		ports.push(port);
	}
	return { openings, ports };
}

/** A sink port needs clear space immediately outside its entire posed aperture. */
export function readExposedPrismGuest(
	guest: ModuleBody,
	pieces: readonly FaceLoops[],
	operation: string
) {
	const ports = guest.ports.filter(({ aperture, frame, clearanceM }) => {
		const rim = aperture.map((point) => readPortPoint(frame, point));
		const outward = scaled(
			frame.normal,
			Math.max(cutGridM, clearanceM ?? defaults.sinkPortClearanceM)
		);
		const probe = joinedRingFaces(
			rim,
			rim.map((point) => sum(point, outward))
		);
		const planes = readMaterialPlanes(probe);
		return pieces.every((piece) => !prismIntersects(piece, planes));
	});
	const occluded = new Set(
		guest.ports.filter((port) => !ports.includes(port)).map(({ socket }) => socket)
	);
	const patches = guest.patches.map((patch) =>
		occluded.has(patch.id) ? { ...patch, dockable: false } : patch
	);
	const cutPorts: CutPortRecord[] = guest.ports
		.filter(({ socket }) => occluded.has(socket))
		.map((port) => ({
			source: readPortRef(port),
			sourceFace: { body: guest.id, face: port.socket },
			cut: operation,
			status: 'rejected'
		}));
	return { body: { ...guest, ports, patches }, cutPorts };
}
