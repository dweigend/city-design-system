import type { JointLoad } from '../../domain/structure';
import { bodyLoadJointId, type BearingLayout, type StructureSite } from './systems';

/** An additional downward force in kN on a body, or on one of its addressed faces. */
export type DeadLoad = Readonly<{ body: string; face?: string; forceKN: number }>;

function readLoadJoints(load: DeadLoad, site: StructureSite, layout: BearingLayout) {
	const body = site.bodies.find(({ id }) => id === load.body);
	if (!body) throw new RangeError(`Unknown dead load body "${load.body}"`);
	const face = body.patches.find(({ id }) => id === load.face);
	if (load.face !== undefined && !face)
		throw new RangeError(`Unknown dead load face "${load.face}" on "${load.body}"`);
	const bodyJoints = layout.bodyJoints?.get(body.id);
	if (bodyJoints) return bodyJoints;
	if (body.physical?.free) return [bodyLoadJointId(body.id)];
	const cells = face?.cell ? [face.cell] : body.cells;
	const joints = cells.flatMap((cell) => layout.cellJoints.get(cell) ?? []);
	if (!joints.length) throw new RangeError(`Missing load joint for "${load.body}"`);
	return [...new Set(joints)];
}

export function readCombinedLoads(
	loads: readonly JointLoad[],
	deadLoads: readonly DeadLoad[],
	site: StructureSite,
	layout: BearingLayout
): readonly JointLoad[] {
	if (!deadLoads.length) return loads;
	const combined = new Map(loads.map(({ joint, forceKN }) => [joint, forceKN]));
	for (const load of deadLoads) {
		if (!Number.isFinite(load.forceKN) || load.forceKN < 0)
			throw new RangeError(`Invalid dead load force for "${load.body}"`);
		const joints = readLoadJoints(load, site, layout);
		// Subtract successive cumulative shares so even subnormal forces survive the split.
		let allocatedKN = 0;
		for (const [index, joint] of joints.entries()) {
			const throughKN = load.forceKN * ((index + 1) / joints.length);
			combined.set(joint, (combined.get(joint) ?? 0) + (throughKN - allocatedKN));
			allocatedKN = throughKN;
		}
	}
	return [...combined].map(([joint, forceKN]) => ({ joint, forceKN }));
}
