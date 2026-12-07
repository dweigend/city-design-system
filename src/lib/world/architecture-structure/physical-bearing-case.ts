import { defaults } from '../../../config/architecture-structure';
import { bounds, distance, type Vec3 } from '../../core/geometry';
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

const half = /* Exact arithmetic: midpoint factor. */ 0.5;
const section = 'heavy';
const tolerance = spanStock.toleranceM;

function freeBodyWeightKN(body: ModuleBody) {
	const volume = body.physical?.pieces.reduce((sum, faces) => sum + readPhysicalVolume(faces), 0);
	if (!volume || volume <= 0)
		throw new RangeError(`Free body ${body.id} has no load-bearing volume`);
	return volume * defaults.freeBodyLoadKNM3;
}

function readBounds(body: ModuleBody) {
	const range = bounds(body.patches.flatMap(({ inset }) => inset));
	if (!range) throw new RangeError(`Free body ${body.id} has no extent`);
	return range;
}

function addAttachedLoad(body: ModuleBody, site: StructureSite, fork: Fork) {
	const support = site.physicalBearings?.find(({ seat }) => seat.module === body.id);
	const ports = readPortIndex(site.bodies);
	if (!support && site.reportUnsupportedFreeBodies) {
		const { min, max } = readBounds(body);
		const id = bodyLoadJointId(body.id);
		const position: Vec3 = [(min[0] + max[0]) * half, (min[1] + max[1]) * half, min[2]];
		fork.joints.set(id, { id, position, support: 'free' });
		return;
	}
	if (!support || !ports.has(readPortKey(support.seat)) || !ports.has(readPortKey(support.bearing)))
		throw new RangeError(`Free body ${body.id} requires a named surviving bearing path`);
	const {
		id,
		mode,
		contacts: [start, end],
		leverArmM,
		loadPoint
	} = support;
	const { min, max } = readBounds(body);
	const position: Vec3 =
		loadPoint ??
		(mode === 'moment' ? [half * (min[0] + max[0]), half * (min[1] + max[1]), start[2]] : start);
	const from = bodyLoadJointId(body.id);
	fork.joints.set(from, { id: from, position, support: 'free' });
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
		fork.loads.push({ joint: bodyLoadJointId(body.id), forceKN: freeBodyWeightKN(body) });
		if (body.physical?.free !== 'attached') continue;
		const receiver = addAttachedLoad(body, site, fork);
		if (receiver) receivers.push(receiver);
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
