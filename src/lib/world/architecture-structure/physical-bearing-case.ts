import { defaults } from '../../../config/architecture-structure';
import { distance } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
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
import { readCombinedLoads } from './dead-loads';
import { createPhysicalLoadJoint } from './physical-ground';
import { spanStock } from '../../domain/module-connection';
import {
	bodyLoadJointId,
	type BearingLayout,
	type StructureSite,
	type StructuralLoadCase
} from './systems';

type Fork = {
	joints: Map<string, StructuralJoint>;
	members: StructuralMember[];
	transfers: LoadTransfer[];
	loads: JointLoad[];
};

const memberRoles = { compression: 'column', moment: 'beam', tie: 'tie' } as const;
const section = 'heavy';
const tolerance = spanStock.toleranceM;

function freeBodyWeightKN(body: ModuleBody) {
	const volume = body.physical?.pieces.reduce((sum, faces) => sum + readPhysicalVolume(faces), 0);
	if (!volume || volume <= 0)
		throw new RangeError(`Free body ${body.id} has no load-bearing volume`);
	return volume * defaults.freeBodyLoadKNM3;
}

function hasBearingEnds(support: NonNullable<StructureSite['physicalBearings']>[number], site: StructureSite) {
	const { seat, bearing, faceContact } = support;
	if (faceContact)
		return [seat, bearing].every(({ module, socket }) =>
			site.bodies.some(({ id, patches }) => id === module && patches.some(({ id }) => id === socket))
		);
	const ports = readPortIndex(site.bodies);
	return ports.has(readPortKey(seat)) && ports.has(readPortKey(bearing));
}

function addAttachedLoad(body: ModuleBody, site: StructureSite, fork: Fork) {
	const support = site.physicalBearings?.find(({ seat }) => seat.module === body.id);
	if (!support && site.reportUnsupportedFreeBodies) return;
	if (!support || !hasBearingEnds(support, site))
		throw new RangeError(`Free body ${body.id} requires a named surviving bearing path`);
	const {
		id,
		mode,
		contacts: [start, end],
		leverArmM,
		loadPoint
	} = support;
	const load = createPhysicalLoadJoint(body, start[2]);
	const position = loadPoint ?? (mode === 'moment' ? load.position : start);
	const from = load.id;
	fork.joints.set(from, { ...load, position });
	const contact = encodeKey([id, 'contact']);
	fork.joints.set(contact, { id: contact, position: end, support: 'free' });
	fork.members.push({
		id,
		from,
		to: contact,
		section,
		role: memberRoles[mode]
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
	{ contact, host, id, from }: NonNullable<ReturnType<typeof addAttachedLoad>>,
	fork: Fork,
	site: StructureSite,
	layout: BearingLayout
) {
	const anchor = fork.joints.get(contact);
	const hostJoints =
		site.bodies
			.find(({ id }) => id === host)
			?.cells.flatMap((cell) => layout.cellJoints.get(cell) ?? []) ?? [];
	const candidates = new Set([
		...hostJoints,
		...(layout.bodyJoints?.get(host) ?? []),
		bodyLoadJointId(host)
	]);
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

function addIndependentLoads(
	freeBodies: readonly ModuleBody[],
	site: StructureSite,
	layout: BearingLayout,
	fork: Fork
) {
	const receivers = [];
	for (const body of freeBodies) {
		const joint = bodyLoadJointId(body.id);
		fork.loads.push({ joint, forceKN: freeBodyWeightKN(body) });
		if (body.physical?.free === 'attached') {
			const receiver = addAttachedLoad(body, site, fork);
			if (receiver) receivers.push(receiver);
		}
		if (!fork.joints.has(joint)) fork.joints.set(joint, createPhysicalLoadJoint(body));
	}
	for (const attachment of receivers) joinReceiver(attachment, fork, site, layout);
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
	const framedLoads = [];
	const independent = [];
	for (const body of free) {
		if (layout.bodyJoints?.has(body.id))
			framedLoads.push({ body: body.id, forceKN: freeBodyWeightKN(body) });
		else independent.push(body);
	}
	const fork: Fork = {
		joints: new Map(graph.joints.map((joint) => [joint.id, joint])),
		members: [...graph.members],
		transfers: [...(transfers ?? [])],
		loads: [...readCombinedLoads(loads, framedLoads, site, layout)]
	};
	addIndependentLoads(independent, site, layout, fork);
	const resolved = createMemberGraph({
		...graph,
		joints: [...fork.joints.values()],
		members: fork.members
	});
	if (!site.reportUnsupportedFreeBodies)
		assertFounded(resolved, fork, [...free, ...hollowed], transfers);
	return {
		loadCase: { graph: resolved, loads: fork.loads, transfers: fork.transfers },
		footings: layout.freeBodyFootings ?? []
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
