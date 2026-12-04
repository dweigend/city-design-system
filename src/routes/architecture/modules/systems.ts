import type { Vec3 } from '../../../lib/core/geometry';
import type {
	JointLoad,
	MemberGraph,
	StructuralJoint,
	StructuralMember
} from '../../../lib/domain/structure';
import { defaults } from '../../../config/module-study';
import type { CellRef } from './address';
import type { FittedConnection } from './connections';
import type { ModuleBody } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './site';

/** The members a structural system lays out for the modules, before connections join in, and
 * the joint that carries the load of each occupied cell. */
export type BearingLayout = Readonly<{
	joints: readonly StructuralJoint[];
	members: readonly StructuralMember[];
	/** Load joints of each occupied cell. */
	cellJoints: ReadonlyMap<CellRef, readonly string[]>;
}>;

/** Module input of a structural system. */
export type StructureSite = Readonly<{
	site: Site;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
}>;

/** A registered way module loads reach the ground (FORM-13). */
export type StructuralSystem = Readonly<{
	id: string;
	layout(site: StructureSite): BearingLayout;
	resolve(
		layout: BearingLayout,
		joints: readonly FittedConnection[],
		site: StructureSite
	): Readonly<{ graph: MemberGraph; loads: readonly JointLoad[] }>;
}>;

export const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
export const pointKey = (point: Vec3) =>
	point.map((value) => value.toFixed(defaults.pointKeyDecimals)).join(',');

/** Splits the nominal cell load evenly over the load joints of every occupied cell. */
export function cellLoads(layout: BearingLayout): JointLoad[] {
	const loads = new Map<string, number>();
	for (const joints of layout.cellJoints.values())
		for (const joint of joints)
			loads.set(joint, (loads.get(joint) ?? 0) + defaults.cellLoadKN / joints.length);
	return [...loads].map(([joint, forceKN]) => ({ joint, forceKN }));
}
