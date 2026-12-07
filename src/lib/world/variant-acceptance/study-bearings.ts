import type { ModuleBody, Occupancy } from '../../domain/module-body';
import type { BearResult } from '../architecture-graph';
import type { AcceptanceInput } from './types';

type JointEntry = readonly [string, readonly string[]];

export function readStudyBearings(
	bearing: BearResult,
	bodies: readonly ModuleBody[],
	occupancy: Occupancy,
	attachments: readonly JointEntry[] = []
): AcceptanceInput['bear'] {
	const jointsByBody = new Map(bodies.map(({ id }) => [id, new Set<string>()]));
	for (const [cell, body] of occupancy) {
		const joints = jointsByBody.get(body);
		if (joints) for (const joint of bearing.layout.cellJoints.get(cell) ?? []) joints.add(joint);
	}
	const bodyEntries = Array.from(jointsByBody, ([body, joints]): JointEntry => [body, [...joints]]);
	return {
		graph: bearing.graph,
		bodyJoints: Object.fromEntries([...bodyEntries, ...attachments]),
		foundationJoints: bearing.graph.joints
			.filter(({ support }) => support !== 'free')
			.map(({ id }) => id)
	};
}

export function readSupportJoints({ id }: { id: string }): JointEntry {
	return [id, [`${id}/seat`, `${id}/foot`]];
}
