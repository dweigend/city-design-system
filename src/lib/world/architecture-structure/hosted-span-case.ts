import { distance, type Vec3 } from '../../core/geometry';
import { spanStock } from '../../domain/module-connection';
import { createMemberGraph } from '../../domain/structure';
import {
	bodyLoadJointId,
	type BearingLayout,
	type StructuralLoadCase,
	type StructureSite
} from './systems';

function readReceiver(
	host: string,
	seat: Vec3,
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase
) {
	const cells = site.bodies.find(({ id }) => id === host)?.cells ?? [];
	const candidates = new Set([
		bodyLoadJointId(host),
		...(layout.bodyJoints?.get(host) ?? []),
		...cells.flatMap((cell) => layout.cellJoints.get(cell) ?? [])
	]);
	const receiver = base.graph.joints
		.filter(({ id }) => candidates.has(id))
		.reduce<(typeof base.graph.joints)[number] | undefined>(
			(nearest, joint) =>
				!nearest || distance(seat, joint.position) < distance(seat, nearest.position)
					? joint
					: nearest,
			undefined
		);
	if (!receiver) throw new RangeError(`Span bearing on ${host} requires a load joint`);
	return receiver;
}

function readSeatPositions(seats: readonly Vec3[], contacts: readonly [Vec3, Vec3]) {
	return [seats[0] ?? contacts[0], seats.at(-1) ?? contacts[1]];
}

/** Routes the two seats of a circulation span into its host bodies. */
export function readHostedSpanCase(
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase
): StructuralLoadCase {
	const spans = site.spanBearings?.filter((span) => span.hosts !== undefined) ?? [];
	if (!spans.length) return base;
	const joints = [...base.graph.joints];
	const members = [...base.graph.members];
	const loads = new Map(base.loads.map(({ joint, forceKN }) => [joint, forceKN]));
	const transfers = [...(base.transfers ?? [])];
	for (const { id, hosts, contacts, seats } of spans) {
		const positions = readSeatPositions(seats, contacts);
		for (const [index, host] of hosts.entries()) {
			const position = positions[index];
			const receiver = readReceiver(host, position, site, layout, base);
			const forceKN = spanStock.supportLoadKN;
			if (distance(position, receiver.position) <= spanStock.toleranceM) {
				loads.set(receiver.id, (loads.get(receiver.id) ?? 0) + forceKN);
				continue;
			}
			const seat = `${id}/seat/${index}`;
			const member = `${seat}/bearing`;
			joints.push({ id: seat, position, support: 'free' });
			loads.set(seat, forceKN);
			members.push({ id: member, from: seat, to: receiver.id, role: 'beam', section: 'heavy' });
			transfers.push({
				id: member,
				loadJoint: seat,
				supportJoint: receiver.id,
				memberIds: [member],
				mode: position[2] < receiver.position[2] ? 'tie' : 'compression'
			});
		}
	}
	return {
		graph: createMemberGraph({ ...base.graph, joints, members }),
		loads: Array.from(loads, ([joint, forceKN]) => ({ joint, forceKN })),
		transfers
	};
}
