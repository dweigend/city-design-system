import { readPortPoint } from '../../core/object';
import type { LoadTransfer, StructuralJoint, StructuralMember } from '../../domain/structure';
import { pairKey, type ResolvedDockBearing } from './systems';

const bodyJoint = (module: string) => `body/${module}`;

/** A bearing member from the upper joint down to the lower one. */
export function bearing(from: string, to: string, id = pairKey(from, to)): StructuralMember {
	return { id, from, to, role: 'column', section: 'heavy' };
}

// A below-grade station bears on its own surveyed footing while its side ports provide access.
export function readElevatedDocks(
	docks: readonly ResolvedDockBearing[] | undefined,
	datumZ: number
) {
	return docks?.filter(({ contact }) => contact[2] >= datumZ) ?? [];
}

/** Each cantilever sends its complete body load through the named core socket. The socket
 * then bears down through the grounded core. Reserved moment members cannot become fallback
 * routes in gravity. The horizontal lever is measured to the centre of the docked body. */
export function readDockTransfers(
	joints: StructuralJoint[],
	docks: readonly ResolvedDockBearing[]
) {
	const indices = new Map(joints.map(({ id }, index) => [id, index]));
	const supports: StructuralJoint[] = [];
	const members: StructuralMember[] = [];
	const transfers: LoadTransfer[] = [];
	for (const { id, core, port, contact } of docks) {
		const loadJoint = bodyJoint(id);
		const index = indices.get(loadJoint) as number;
		const joint = joints[index];
		const [x, y] = joint.position;
		const [a, b] = contact;
		const supportJoint = `dock-seat/${id}`;
		const memberId = `dock-arm/${id}`;
		// The dock load acts at its floor; its side socket has a higher centre. Even if
		// the graph loses its transfer edge, ordinary descending gravity cannot carry it.
		const floorZ = Math.min(...port.aperture.map((point) => readPortPoint(port.frame, point)[2]));
		joints[index] = { ...joint, position: [x, y, floorZ] };
		supports.push({ id: supportJoint, position: contact, support: 'free' });
		members.push(
			{ id: memberId, from: loadJoint, to: supportJoint, role: 'beam', section: 'heavy' },
			bearing(supportJoint, bodyJoint(core.owner), `dock-bearing/${id}`)
		);
		transfers.push({
			id: memberId,
			mode: 'moment',
			loadJoint,
			supportJoint,
			memberIds: [memberId],
			leverArmM: Math.hypot(x - a, y - b)
		});
	}
	return { supports, members, transfers };
}
