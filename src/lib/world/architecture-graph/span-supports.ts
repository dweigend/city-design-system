import { displacement, dotProduct, type Vec3 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { foundationDepthM } from '../../../config/architecture-growth';
import {
	hasBearingMaterial,
	readPortKey,
	readPortRef,
	type ModulePort,
	type PortRef,
	type SinkSolid
} from '../../domain/module-body';
import { hasSpanPortFit, readSpanLoft, spanStock } from '../../domain/module-connection';
import { boundSolid, solidsOverlap } from './solid-clearance';
import { contactLoop, createSupportPort, groundBearing } from './support-ground';
import type { StructureSite } from '../architecture-structure';

const up: Vec3 = /* Exact arithmetic: world vertical basis. */ [0, 0, 1];
const down: Vec3 = /* Exact arithmetic: underside normal. */ [0, 0, -1];
const tolerance = spanStock.toleranceM;

export type ResolvedSpanSupport = Readonly<{
	id: string;
	material: SinkSolid;
	seat: ModulePort;
	bearing: ModulePort;
	contacts: readonly [Vec3, Vec3];
	patchM: readonly Vec3[];
	ground: boolean;
	wall?: true;
}>;

function readRoofBearings(site: StructureSite, seat: ModulePort, top: Vec3) {
	return site.bodies.flatMap((body) =>
		body.ports.flatMap((bearing) => {
			const { role, frame } = bearing;
			if (
				bearing.owner === seat.owner ||
				role.facing !== 'roof' ||
				dotProduct(frame.normal, up) < 1 - tolerance
			)
				return [];
			const contact: Vec3 = [top[0], top[1], frame.origin[2]];
			const footprint = contactLoop(contact);
			return top[2] - contact[2] > tolerance &&
				hasSpanPortFit(bearing, footprint) &&
				hasBearingMaterial(body, bearing, footprint, tolerance)
				? [{ port: bearing, contact, ground: false }]
				: [];
		})
	);
}

function validateSupportSeat(site: StructureSite, seat: ModulePort, top: Vec3) {
	if (
		seat.role.facing !== 'floor' ||
		dotProduct(seat.frame.normal, down) < 1 - tolerance ||
		!hasSpanPortFit(seat, contactLoop(top))
	)
		return 'Support seat misses a horizontal underside';
	const seatBody = site.bodies.find(({ id }) => id === seat.owner);
	if (seatBody && !hasBearingMaterial(seatBody, seat, contactLoop(top), tolerance))
		return 'Support seat has no surviving solid material';
}

export function resolveSpanSupport(
	id: string,
	seat: ModulePort,
	site: StructureSite,
	materials: readonly SinkSolid[],
	requested?: PortRef
): ResolvedSpanSupport | string {
	const top = seat.frame.origin;
	const problem = validateSupportSeat(site, seat, top);
	if (problem) return problem;
	const roof = readRoofBearings(site, seat, top);
	const ground = groundBearing(id, top, site);
	const candidates = [
		...roof,
		...(ground && top[2] - ground.contact[2] > tolerance ? [ground] : [])
	].sort((a, b) => b.contact[2] - a.contact[2]);
	const bearing = requested
		? candidates.find(
				(candidate) => readPortKey(readPortRef(candidate.port)) === readPortKey(requested)
			)
		: candidates[0];
	if (!bearing) return 'Support has no bearing below its seat';
	const patchM = contactLoop(top).toReversed();
	const facesM = readSpanLoft(patchM, contactLoop(bearing.contact).toReversed());
	const solid = boundSolid(facesM);
	const block = materials.find((piece) => solidsOverlap(solid, boundSolid(piece.facesM)));
	if (block) return `Support clearance blocked by ${block.body}`;
	return {
		id,
		seat,
		bearing: bearing.port,
		contacts: [top, bearing.contact],
		patchM,
		ground: bearing.ground,
		material: { body: id, facesM }
	};
}

export function createSpanSeat(owner: string, socket: string, cell: string | null, point: Vec3) {
	return createSupportPort(owner, socket, cell, point, true);
}

export function readSupportLink({ id, seat, bearing, contacts }: ResolvedSpanSupport) {
	return {
		id,
		role: 'support' as const,
		ends: [readPortRef(seat), readPortRef(bearing)] as const,
		contactsM: contacts
	};
}

export function readSpanFooting({ id, contacts: [, foot] }: ResolvedSpanSupport): Part {
	return {
		id: `${id}/footing`,
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon: contactLoop(foot).map(([x, y]) => [x, y]),
			base: foot[2] - foundationDepthM,
			top: foot[2]
		}
	};
}

export function readCantileverRatio(
	axis: Vec3,
	points: readonly Vec3[],
	supports: readonly ResolvedSpanSupport[]
) {
	const along = (point: Vec3) => dotProduct(displacement(points[0], point), axis);
	const extents = points.map(along);
	const bearings = supports.flatMap(({ patchM }) => patchM.map(along));
	const first = Math.min(...bearings);
	const last = Math.max(...bearings);
	return Math.max(first - Math.min(...extents), Math.max(...extents) - last) / (last - first);
}
