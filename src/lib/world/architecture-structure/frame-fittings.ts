import { defaults } from '../../../config/architecture-structure';
import { bounds, distance, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import {
	isAlteredBody,
	readBodyPatches,
	readFacing,
	type BodyPatch,
	type ModuleBody
} from '../../domain/module-body';
import type { StructuralJoint, StructuralMember } from '../../domain/structure';
import { readLatticeMemberRole } from '../city-structure';
import {
	readBearingRoofs,
	readFittedSeat,
	readNominalRests,
	readRoofContacts
} from './bearing-contacts';
import { bodyLoadJointId, pairKey, type BearingLayout, type StructureSite } from './systems';

const toleranceM = defaults.frameBearingToleranceM;

type Fitting = Readonly<{
	body: ModuleBody;
	joint: StructuralJoint;
	floors: readonly BodyPatch[];
	seats: ReadonlyMap<BodyPatch, Vec3>;
}>;

function readFitting(body: ModuleBody, site: StructureSite['site']): Fitting {
	const { min, max } = required(
		bounds(body.patches.flatMap(({ inset }) => inset)),
		'fitted body extent'
	);
	const floors = body.patches.filter(({ normal }) => readFacing(normal) === 'floor');
	const nominal = readBodyPatches(site, body.cells).filter(
		({ normal }) => readFacing(normal) === 'floor'
	);
	const seats = new Map(
		floors.flatMap((floor) => {
			const point = readFittedSeat(floor, nominal);
			return point ? [[floor, point] as const] : [];
		})
	);
	return {
		body,
		joint: {
			id: bodyLoadJointId(body.id),
			position: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]],
			support: 'free'
		},
		floors,
		seats
	};
}

function readReceiver(point: Vec3, receivers: readonly (StructuralJoint | undefined)[]) {
	let nearest: StructuralJoint | undefined;
	let gapM = Infinity;
	for (const receiver of receivers) {
		if (!receiver || receiver.position[2] > point[2] + toleranceM) continue;
		const candidateGapM = distance(point, receiver.position);
		if (candidateGapM < gapM) {
			nearest = receiver;
			gapM = candidateGapM;
		}
	}
	return nearest;
}

type Seat = Readonly<{ point: Vec3; receiver: string }>;

function readSeat(point: Vec3, receiver: StructuralJoint): Seat {
	const receiverZ = receiver.position[2];
	return {
		point: Math.abs(receiverZ - point[2]) <= toleranceM ? [point[0], point[1], receiverZ] : point,
		receiver: receiver.id
	};
}

function readFrameSeat(
	floor: BodyPatch,
	point: Vec3 | undefined,
	joints: ReadonlyMap<string, StructuralJoint>,
	layout: BearingLayout
) {
	if (floor.cell === null || !point) return;
	const receiver = readReceiver(
		point,
		(layout.cellJoints.get(floor.cell) ?? []).map((id) => joints.get(id))
	);
	if (receiver) return readSeat(point, receiver);
}

function readRoofSeats(
	body: ModuleBody,
	floor: BodyPatch,
	roofs: ReturnType<typeof readBearingRoofs>,
	receivers: ReadonlyMap<string, readonly (StructuralJoint | undefined)[]>,
	nominalHosts: readonly (readonly [string, string])[]
) {
	const seats = new Map<string, Seat>();
	const contacts = readRoofContacts(body, floor, roofs, (host) =>
		nominalHosts.some(([, lower]) => lower === host)
	);
	// If patches share a receiver, keep the same contact regardless of incoming body order.
	const contactsByFace = contacts.map((contact) => ({
		...contact,
		key: encodeKey([contact.body.id, contact.patch.id])
	}));
	contactsByFace.sort((first, second) =>
		first.key < second.key ? -1 : Number(first.key !== second.key)
	);
	for (const { body: lower, point } of contactsByFace) {
		const receiver = readReceiver(point, receivers.get(lower.id) ?? []);
		if (receiver && !seats.has(receiver.id)) seats.set(receiver.id, readSeat(point, receiver));
	}
	return [...seats.values()];
}

/** A coincident seat and load point share one joint, while all other seats stay connected. */
function readSharedJoints(
	contacts: ReadonlyMap<string, readonly Seat[]>,
	joints: ReadonlyMap<string, StructuralJoint>
) {
	const aliases = new Map<string, string>();
	const jointId = (id: string) => {
		let current = id;
		while (aliases.has(current)) current = required(aliases.get(current), 'shared frame joint');
		return current;
	};
	const priority = (id: string) => {
		const joint = required(joints.get(id), 'shared frame joint');
		if (joint.support !== 'free') return 0;
		if (!contacts.has(id)) return 1;
		return /* Exact arithmetic: fitted joints follow supports and original frame joints. */ 2;
	};
	for (const [id, seats] of contacts) {
		const load = required(joints.get(id), 'fitted body load joint');
		for (const { receiver } of seats) {
			const support = required(joints.get(receiver), 'frame seat receiver');
			if (distance(load.position, support.position) !== 0) continue;
			const loadId = jointId(id);
			const supportId = jointId(receiver);
			if (loadId === supportId) continue;
			const loadWins =
				priority(loadId) < priority(supportId) ||
				(priority(loadId) === priority(supportId) && loadId < supportId);
			if (loadWins) aliases.set(supportId, loadId);
			else aliases.set(loadId, supportId);
		}
	}
	return { jointId, aliases };
}

function addSeat(
	loadJoint: StructuralJoint,
	{ id: seatId, point }: Seat & Readonly<{ id: string }>,
	receiver: StructuralJoint,
	joints: Map<string, StructuralJoint>,
	members: Map<string, StructuralMember>
) {
	if (loadJoint.id === receiver.id) return;
	const receiverZ = receiver.position[2];
	const loadZ = loadJoint.position[2];
	if (receiverZ > loadZ || receiverZ > point[2] + toleranceM) return;
	// Equal-height transfers stay horizontal and other contacts descend to the receiver.
	const contact: Vec3 = [point[0], point[1], Math.max(point[2], receiverZ)];
	const join = (start: StructuralJoint, end: StructuralJoint, segment: string) => {
		const edge = { id: encodeKey([seatId, segment]), from: start.id, to: end.id };
		const pair = pairKey(start.id, end.id);
		if (!members.has(pair))
			members.set(pair, {
				...edge,
				role: readLatticeMemberRole(edge, start, end),
				section: 'heavy'
			});
	};
	if (
		distance(contact, receiver.position) <= toleranceM ||
		distance(contact, loadJoint.position) <= toleranceM
	) {
		join(loadJoint, receiver, 'contact');
		return;
	}
	const seat: StructuralJoint = { id: seatId, position: contact, support: 'free' };
	joints.set(seatId, seat);
	join(loadJoint, seat, 'body');
	join(seat, receiver, 'support');
}

function readRoofReceivers(
	bodies: readonly ModuleBody[],
	joints: ReadonlyMap<string, StructuralJoint>,
	layout: BearingLayout
) {
	return new Map(
		bodies.map((body) => {
			const loadJoint = joints.get(bodyLoadJointId(body.id));
			const receivers = loadJoint
				? [loadJoint]
				: [...new Set(body.cells.flatMap((cell) => layout.cellJoints.get(cell) ?? []))].map((id) =>
						joints.get(id)
					);
			return [body.id, receivers];
		})
	);
}

export function readFrameFittings({ site, occupancy, bodies }: StructureSite) {
	const fittings = new Map(
		bodies
			.filter((body) => isAlteredBody(body) && !body.physical?.free)
			.map((body) => [body.id, readFitting(body, site)])
	);
	// A displaced body can still load a lower body. Its former cells do not
	// add an independent cage and feet when none of their floor seats survives.
	const fittingOccupancy = fittings.size
		? new Map(
				[...occupancy].filter(
					([, id]) => !fittings.has(id) || Boolean(fittings.get(id)?.seats.size)
				)
			)
		: occupancy;
	return { fittings, occupancy: fittingOccupancy };
}

/** Attaches real floor contacts to the selected lattice or to an actual lower body. An
 * altered module with no seat retains its load on a disconnected joint. */
export function readFittedFrame(
	input: StructureSite,
	layout: BearingLayout,
	fittings: ReadonlyMap<string, Fitting>
): BearingLayout {
	if (!fittings.size) return layout;

	const joints = new Map(layout.joints.map((joint) => [joint.id, joint]));
	const cellJoints = new Map(layout.cellJoints);
	for (const { joint } of fittings.values()) joints.set(joint.id, joint);
	const bearers = input.bodies.filter(({ physical }) => physical?.free !== 'attached');
	const roofs = readBearingRoofs(bearers);
	const receivers = readRoofReceivers(bearers, joints, layout);
	const nominalHosts = Map.groupBy(readNominalRests(input), ([upper]) => upper);
	const contacts = new Map(
		[...fittings.values()].map(({ body, joint, floors, seats }) => {
			const verifiedSeats = floors.flatMap((floor) => {
				const frameSeat = readFrameSeat(floor, seats.get(floor), joints, layout);
				const floorSeats = frameSeat
					? [frameSeat]
					: readRoofSeats(body, floor, roofs, receivers, nominalHosts.get(body.id) ?? []);
				return floorSeats.map((seat) => ({
					...seat,
					id: encodeKey([
						'frame-seat',
						body.id,
						floor.id,
						...(floorSeats.length > 1 ? [seat.receiver] : [])
					])
				}));
			});
			const [east, north, baseZ] = joint.position;
			const loadZ = verifiedSeats.length
				? Math.max(...verifiedSeats.map(({ point }) => point[2]))
				: baseZ;
			joints.set(joint.id, { ...joint, position: [east, north, loadZ] });
			for (const cell of body.cells) cellJoints.set(cell, [joint.id]);
			return [joint.id, verifiedSeats];
		})
	);
	const { jointId, aliases } = readSharedJoints(contacts, joints);
	for (const id of aliases.keys()) joints.delete(id);
	if (aliases.size) {
		for (const [cell, ids] of cellJoints) cellJoints.set(cell, [...new Set(ids.map(jointId))]);
	}
	const members = new Map(
		layout.members.map((member) => {
			const from = jointId(member.from);
			const to = jointId(member.to);
			return [pairKey(from, to), { ...member, from, to }];
		})
	);
	for (const [id, seats] of contacts) {
		const loadJoint = required(joints.get(jointId(id)), 'fitted body load joint');
		for (const seat of seats) {
			const receiver = required(joints.get(jointId(seat.receiver)), 'frame seat receiver');
			addSeat(loadJoint, seat, receiver, joints, members);
		}
	}
	return { ...layout, joints: [...joints.values()], members: [...members.values()], cellJoints };
}
