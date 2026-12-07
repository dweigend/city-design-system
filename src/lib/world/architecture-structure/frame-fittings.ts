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
import { readFittedRest, readFittedSeat } from './bearing-contacts';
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
	const loadZ = Math.max(min[2], ...[...seats.values()].map((point) => point[2]));
	return {
		body,
		joint: {
			id: bodyLoadJointId(body.id),
			position: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, loadZ],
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
		if (!receiver || receiver.position[2] > point[2]) continue;
		const candidateGapM = distance(point, receiver.position);
		if (candidateGapM < gapM) {
			nearest = receiver;
			gapM = candidateGapM;
		}
	}
	return nearest;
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
	if (receiver) return { point, receiver };
}

type Roof = Readonly<{
	body: ModuleBody;
	patch: BodyPatch;
	receivers: readonly (StructuralJoint | undefined)[];
}>;

function readRoofSeat(
	fitting: Fitting,
	floor: BodyPatch,
	roofs: readonly Roof[],
	occupancy: StructureSite['occupancy']
) {
	let best: { point: Vec3; receiver: StructuralJoint } | undefined;
	for (const { body, patch, receivers } of roofs) {
		if (body.id === fitting.body.id) continue;
		const levelOnly = Boolean(
			fitting.body.inserted || fitting.body.carved || body.inserted || body.carved
		);
		const nominalHost = floor.across !== null && occupancy.get(floor.across) === body.id;
		if (levelOnly && !nominalHost && !fitting.body.insertHosts?.includes(body.id)) continue;
		const point = readFittedRest(floor, patch, { levelOnly });
		if (!point || (best && point[2] <= best.point[2])) continue;
		const receiver = readReceiver(point, receivers);
		if (receiver) best = { point, receiver };
	}
	return best;
}

function addSeat(
	fitting: Fitting,
	floor: BodyPatch,
	{ point, receiver }: { point: Vec3; receiver: StructuralJoint },
	joints: Map<string, StructuralJoint>,
	members: Map<string, StructuralMember>
) {
	const loadJoint = fitting.joint;
	// A rigid body can carry load to any verified patch. A horizontal transfer or
	// a downhill seat runs through the same members as the lattice below it.
	if (point[2] > loadJoint.position[2] + toleranceM) return;
	const contact: Vec3 = [point[0], point[1], Math.min(point[2], loadJoint.position[2])];
	const seatId = encodeKey(['frame-seat', fitting.body.id, floor.id]);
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
	if (distance(loadJoint.position, receiver.position) <= toleranceM) return receiver.id;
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

function readRoofs(
	input: StructureSite,
	fittings: ReadonlyMap<string, Fitting>,
	joints: ReadonlyMap<string, StructuralJoint>,
	layout: BearingLayout
): readonly Roof[] {
	return input.bodies.flatMap((body) => {
		const fitting = fittings.get(body.id);
		const receivers = fitting
			? [fitting.joint]
			: [...new Set(body.cells.flatMap((cell) => layout.cellJoints.get(cell) ?? []))].map((id) =>
					joints.get(id)
				);
		return body.patches
			.filter(({ normal }) => readFacing(normal) === 'roof')
			.map((patch) => ({ body, patch, receivers }));
	});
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
	const members = new Map(
		layout.members.map((member) => [pairKey(member.from, member.to), member])
	);
	const cellJoints = new Map(layout.cellJoints);
	const roofs = readRoofs(input, fittings, joints, layout);
	for (const fitting of fittings.values()) {
		const { body, joint, floors, seats } = fitting;
		joints.set(joint.id, joint);
		let coincidentReceiver: string | undefined;
		for (const floor of floors) {
			const seat =
				readFrameSeat(floor, seats.get(floor), joints, layout) ??
				readRoofSeat(fitting, floor, roofs, input.occupancy);
			if (seat) coincidentReceiver ??= addSeat(fitting, floor, seat, joints, members);
		}
		for (const cell of body.cells) cellJoints.set(cell, [coincidentReceiver ?? joint.id]);
	}
	return { joints: [...joints.values()], members: [...members.values()], cellJoints };
}
