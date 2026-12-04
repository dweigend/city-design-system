import { distance } from '../../core/geometry';
import type { MemberGraph } from './graph';

/** A directed load path with member IDs ordered from the load joint to its support. */
export type LoadTransfer = Readonly<{
	id: string;
	loadJoint: string;
	supportJoint: string;
	mode: 'compression' | 'tie' | 'moment';
	memberIds: readonly string[];
	leverArmM?: number;
}>;

type RejectionReason =
	| 'invalid-id'
	| 'conflicting-transfer'
	| 'invalid-joint'
	| 'invalid-path'
	| 'invalid-direction'
	| 'invalid-lever-arm'
	| 'cycle';

type Rejection = Readonly<{ id: string; reason: RejectionReason }>;
type MemberPassage = Readonly<{ member: number; spanM: number; riseM: number; slope: number }>;
type DirectedTransfer = Readonly<{
	input: LoadTransfer;
	target: number;
	path: readonly MemberPassage[];
}>;

function readPath(
	graph: MemberGraph,
	memberIndices: ReadonlyMap<string, number>,
	jointIndices: ReadonlyMap<string, number>,
	{ loadJoint, supportJoint, memberIds }: LoadTransfer
) {
	const path: MemberPassage[] = [];
	const visited = new Set([loadJoint]);
	let joint = loadJoint;
	if (!Array.isArray(memberIds)) return;
	for (const id of memberIds) {
		if (typeof id !== 'string') return;
		const member = memberIndices.get(id);
		if (member === undefined) return;
		const { from, to } = graph.members[member];
		const next = from === joint ? to : to === joint ? from : undefined;
		if (next === undefined || visited.has(next)) return;
		const a = graph.joints[jointIndices.get(joint) as number].position;
		const b = graph.joints[jointIndices.get(next) as number].position;
		const spanM = distance(a, b);
		const riseM = Math.abs(b[2] - a[2]);
		path.push({ member, spanM, riseM, slope: riseM / spanM });
		visited.add(next);
		joint = next;
	}
	if (joint === supportJoint && path.length) return path;
}

function readDirectionError(
	graph: MemberGraph,
	{ mode, leverArmM }: LoadTransfer,
	source: number,
	target: number
): RejectionReason | undefined {
	const sourceZ = graph.joints[source].position[2];
	const targetZ = graph.joints[target].position[2];
	switch (mode) {
		case 'compression':
			return targetZ > sourceZ ? 'invalid-direction' : undefined;
		case 'tie':
			return targetZ <= sourceZ ? 'invalid-direction' : undefined;
		case 'moment':
			return leverArmM === undefined || !Number.isFinite(leverArmM) || leverArmM <= 0
				? 'invalid-lever-arm'
				: undefined;
		default:
			return 'invalid-direction';
	}
}

function findCycles(transfers: ReadonlyMap<number, DirectedTransfer>) {
	const done = new Set<number>();
	const cycles = new Set<number>();
	for (const source of transfers.keys()) {
		const chain = new Set<number>();
		let next = source;
		while (!done.has(next) && !chain.has(next)) {
			const link = transfers.get(next);
			if (!link) break;
			chain.add(next);
			next = link.target;
		}
		if (chain.has(next)) {
			for (let joint = next; !cycles.has(joint);) {
				cycles.add(joint);
				joint = (transfers.get(joint) as DirectedTransfer).target;
			}
		}
		for (const joint of chain) done.add(joint);
	}
	return cycles;
}

function validateTransfer(
	graph: MemberGraph,
	memberIndices: ReadonlyMap<string, number>,
	jointIndices: ReadonlyMap<string, number>,
	input: LoadTransfer,
	source: number | undefined
): DirectedTransfer | RejectionReason {
	const target = jointIndices.get(input.supportJoint);
	if (
		source === undefined ||
		target === undefined ||
		source === target ||
		graph.joints[source].support !== 'free'
	)
		return 'invalid-joint';
	const path = readPath(graph, memberIndices, jointIndices, input);
	if (!path) return 'invalid-path';
	return readDirectionError(graph, input, source, target) ?? { input, target, path };
}

export function readTransfers(
	graph: MemberGraph,
	inputs: readonly LoadTransfer[],
	jointIndices: ReadonlyMap<string, number>
) {
	const memberIndices = new Map(graph.members.map(({ id }, index) => [id, index]));
	const byId = Map.groupBy(inputs, ({ id }) => id);
	const bySource = Map.groupBy(inputs, ({ loadJoint }) => loadJoint);
	const directed = new Map<number, DirectedTransfer>();
	const claimed = new Set<number>();
	const rejected: Rejection[] = [];

	for (const input of inputs) {
		const { id, loadJoint } = input;
		const source = jointIndices.get(loadJoint);
		if (source !== undefined) claimed.add(source);
		if (typeof id !== 'string' || !id.trim() || /\p{Cc}/u.test(id)) {
			rejected.push({ id, reason: 'invalid-id' });
			continue;
		}
		if (byId.get(id)?.length !== 1 || bySource.get(loadJoint)?.length !== 1) {
			rejected.push({ id, reason: 'conflicting-transfer' });
			continue;
		}
		const checked = validateTransfer(graph, memberIndices, jointIndices, input, source);
		if (typeof checked === 'string') rejected.push({ id, reason: checked });
		else directed.set(source as number, checked);
	}
	for (const joint of findCycles(directed)) {
		rejected.push({ id: (directed.get(joint) as DirectedTransfer).input.id, reason: 'cycle' });
		directed.delete(joint);
	}
	const members = new Set<number>();
	for (const { path } of directed.values()) for (const { member } of path) members.add(member);
	return { directed, claimed, members, rejected };
}
