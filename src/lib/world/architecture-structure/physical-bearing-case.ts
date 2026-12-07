import { defaults } from '../../../config/architecture-structure';
import { bounds, distance, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { Part } from '../../core/object';
import {
	readPhysicalVolume,
	readPortIndex,
	readPortKey,
	type ModuleBody
} from '../../domain/module-body';
import {
	createMemberGraph,
	runGravity,
	type JointLoad,
	type LoadTransfer,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import { spanStock } from '../../domain/module-connection';
import {
	bodyLoadJointId,
	type BearingLayout,
	type StructureSite,
	type StructuralLoadCase
} from './systems';
import { readGroundBearing } from './physical-ground';

type Fork = {
	joints: Map<string, StructuralJoint>;
	members: StructuralMember[];
	transfers: LoadTransfer[];
	loads: JointLoad[];
	footings: Part[];
};

const half = /* Exact arithmetic: midpoint factor. */ 0.5;
const section = 'heavy';
const tolerance = spanStock.toleranceM;

function freeJoint(body: ModuleBody, position: Vec3, fork: Fork) {
	const id = bodyLoadJointId(body.id);
	const volume = body.physical?.pieces.reduce((sum, faces) => sum + readPhysicalVolume(faces), 0);
	if (!volume || volume <= 0)
		throw new RangeError(`Free body ${body.id} has no load-bearing volume`);
	fork.joints.set(id, { id, position, support: 'free' });
	fork.loads.push({ joint: id, forceKN: volume * defaults.freeBodyLoadKNM3 });
	return id;
}

function readBounds(body: ModuleBody) {
	const range = bounds(body.patches.flatMap(({ inset }) => inset));
	if (!range) throw new RangeError(`Free body ${body.id} has no extent`);
	return range;
}

function addGroundLoad(body: ModuleBody, site: StructureSite, fork: Fork) {
	const { point, footings } = readGroundBearing(body, site);
	const [x, y, z] = point;
	const from = freeJoint(body, [x, y, half * (z + readBounds(body).max[2])], fork);
	const to = encodeKey(['free-ground', body.id]);
	fork.joints.set(to, { id: to, position: point, support: 'pinned' });
	fork.members.push({
		id: encodeKey(['free-bearing', body.id]),
		from,
		to,
		section,
		role: 'column'
	});
	fork.footings.push(...footings);
}

function addAttachedLoad(body: ModuleBody, site: StructureSite, fork: Fork) {
	const support = site.physicalBearings?.find(({ seat }) => seat.module === body.id);
	const ports = readPortIndex(site.bodies);
	if (!support || !ports.has(readPortKey(support.seat)) || !ports.has(readPortKey(support.bearing)))
		throw new RangeError(`Free body ${body.id} requires a named surviving bearing path`);
	const {
		id,
		mode,
		contacts: [start, end],
		leverArmM
	} = support;
	const { min, max } = readBounds(body);
	const position: Vec3 =
		mode === 'moment' ? [half * (min[0] + max[0]), half * (min[1] + max[1]), start[2]] : start;
	const from = freeJoint(body, position, fork);
	const contact = encodeKey([id, 'contact']);
	fork.joints.set(contact, { id: contact, position: end, support: 'free' });
	fork.members.push({
		id,
		from,
		to: contact,
		section,
		role: mode === 'tie' ? 'tie' : mode === 'moment' ? 'beam' : 'column'
	});
	fork.transfers.push({
		id,
		loadJoint: from,
		supportJoint: contact,
		memberIds: [id],
		mode,
		...(leverArmM !== undefined && { leverArmM })
	});
	return { from, contact, host: support.bearing.module, id };
}

function joinReceiver(
	{ contact, host, id, from }: ReturnType<typeof addAttachedLoad>,
	fork: Fork,
	site: StructureSite,
	layout: BearingLayout
) {
	const anchor = fork.joints.get(contact);
	const hostJoints =
		site.bodies
			.find(({ id }) => id === host)
			?.cells.flatMap((cell) => layout.cellJoints.get(cell) ?? []) ?? [];
	const candidates = new Set([...hostJoints, bodyLoadJointId(host)]);
	const receiver =
		anchor &&
		[...candidates].reduce<StructuralJoint | undefined>((nearest, joint) => {
			const candidate = fork.joints.get(joint);
			if (!candidate) return nearest;
			if (
				!nearest ||
				distance(anchor.position, candidate.position) < distance(anchor.position, nearest.position)
			)
				return candidate;
			return nearest;
		}, undefined);
	if (!anchor || !receiver)
		throw new RangeError(`Bearing ${id} lands on a body without a load joint`);
	const to = receiver.id;
	if (distance(anchor.position, receiver.position) <= tolerance) {
		fork.joints.delete(contact);
		const member = fork.members.findIndex((member) => member.id === id);
		fork.members[member] = { ...fork.members[member], to };
		const transfer = fork.transfers.findIndex(({ loadJoint }) => loadJoint === from);
		fork.transfers[transfer] = { ...fork.transfers[transfer], supportJoint: to };
		return;
	}
	const link = encodeKey([id, 'receiver']);
	const mode = anchor.position[2] < receiver.position[2] ? 'tie' : 'compression';
	fork.members.push({ id: link, from: contact, to, section, role: 'column' });
	fork.transfers.push({ id: link, loadJoint: contact, supportJoint: to, memberIds: [link], mode });
}

export function readPhysicalLoadCase(
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase
) {
	const free = site.bodies.filter(({ physical }) => physical?.free);
	const hollowed = site.bodies.filter(({ physical }) => physical?.voids?.length);
	if (!free.length && !hollowed.length) return { loadCase: base, footings: [] };
	const { graph, loads, transfers } = base;
	const fork: Fork = {
		joints: new Map(graph.joints.map((joint) => [joint.id, joint])),
		members: [...graph.members],
		loads: [...loads],
		transfers: [...(transfers ?? [])],
		footings: []
	};
	const receivers = [];
	for (const body of free) {
		if (body.physical?.free === 'ground') addGroundLoad(body, site, fork);
		else receivers.push(addAttachedLoad(body, site, fork));
	}
	for (const attachment of receivers) joinReceiver(attachment, fork, site, layout);
	const resolved = createMemberGraph({
		...graph,
		joints: [...fork.joints.values()],
		members: fork.members
	});
	assertFounded(resolved, fork, [...free, ...hollowed], transfers);
	return {
		loadCase: { graph: resolved, loads: fork.loads, transfers: fork.transfers },
		footings: fork.footings
	};
}

function assertFounded(
	resolved: StructuralLoadCase['graph'],
	fork: Fork,
	requiredBodies: readonly ModuleBody[],
	transfers: StructuralLoadCase['transfers']
) {
	const gravity = runGravity(resolved, fork.loads, fork.transfers);
	const required = requiredBodies.find(({ id }) =>
		gravity.unsupported.includes(bodyLoadJointId(id))
	);
	if (
		required ||
		gravity.rejectedTransfers?.some(({ id }) =>
			fork.transfers.some((link) => link.id === id && !transfers?.includes(link))
		)
	)
		throw new RangeError(`Missing founded load path for ${required?.id ?? 'the attached body'}`);
}
