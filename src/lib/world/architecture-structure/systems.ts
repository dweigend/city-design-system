import type { Vec3 } from '../../core/geometry';
import type { Part } from '../../core/object';
import type { CutPortRecord, SinkSolid } from '../../domain/module-body';
import type {
	JointLoad,
	MemberGraph,
	StructuralJoint,
	StructuralMember,
	LoadTransfer
} from '../../domain/structure';
import { defaults } from '../../../config/architecture-structure';
import type { CellRef } from '../../domain/address-space';
import type { CityLattice } from '../../domain/city-volume';
import type { FittedConnection } from '../../domain/module-connection';
import type {
	ModuleBody,
	ModulePassportRegister,
	ModulePort,
	ModuleSite,
	Occupancy,
	PortRef
} from '../../domain/module-body';

/** The members a structural system lays out for the modules, before connections join in, and
 * the joint that carries the load of each occupied cell. */
export type BearingLayout = Readonly<{
	joints: readonly StructuralJoint[];
	members: readonly StructuralMember[];
	/** Footings of free bodies whose grounds are already in the layout. */
	freeBodyFootings?: readonly Part[];
	/** Support joints with a footing supplied by the layout. */
	foundedJoints?: readonly string[];
	/** Lattice joints carrying a physical body in the frame. */
	bodyJoints?: ReadonlyMap<string, readonly string[]>;
	/** Rigid receiver transfers from contacts below their body load joints. */
	transfers?: readonly LoadTransfer[];
	/** Load joints of each occupied cell. */
	cellJoints: ReadonlyMap<CellRef, readonly string[]>;
}>;

/** The paired side sockets of a cantilever and its supporting core. */
export type DockBearing = Readonly<{ id: string; core: PortRef; port: PortRef }>;

export type ResolvedDockBearing = Readonly<{
	id: string;
	core: ModulePort;
	port: ModulePort;
	contact: Vec3;
	throughM: number;
}>;

/** A resolved bearing from an independent body to another body. */
export type PhysicalBearing = Readonly<{
	id: string;
	mode: 'tie' | 'compression' | 'moment';
	seat: PortRef;
	bearing: PortRef;
	/** The two sockets identify material faces when no docking aperture survives. */
	faceContact?: true;
	contacts: readonly [Vec3, Vec3];
	/** Position of the body load joint, when the placed body provides it. */
	loadPoint?: Vec3;
	leverArmM?: number;
	ratio?: number;
	material?: SinkSolid & Readonly<{ faceKeys: readonly string[] }>;
}>;

/** Module input of a structural system. */
type SpanBearing = Readonly<{
	id: string;
	contacts: readonly [Vec3, Vec3];
}> &
	(
		| Readonly<{ lower?: string; upper?: string; hosts?: never }>
		| Readonly<{
				hosts: readonly [string, string];
				seats: readonly Vec3[];
				upper?: never;
				lower?: never;
		  }>
	);

export type StructureSite = Readonly<{
	site: Pick<ModuleSite, 'space' | 'rights'> &
		Readonly<{ lattice: CityLattice; passport?: ModulePassportRegister }>;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
	cutPorts?: readonly CutPortRecord[];
	/** Final material added beyond the occupied infill, for clearance against the frame. */
	placementSolids?: readonly SinkSolid[];
	docks?: readonly ResolvedDockBearing[];
	spanBearings?: readonly SpanBearing[];
	spanFootings?: readonly Part[];
	physicalBearings?: readonly PhysicalBearing[];
	/** Let an edited free body retain its disconnected weight when contact is lost. */
	reportUnsupportedFreeBodies?: true;
}>;

/** Resolved graph and its vertical load case, including any directed transfers. */
export type StructuralLoadCase = Readonly<{
	graph: MemberGraph;
	loads: readonly JointLoad[];
	transfers?: readonly LoadTransfer[];
}>;

/** A registered way module loads reach the ground (FORM-13). */
export type StructuralSystem = Readonly<{
	id: string;
	layout(site: StructureSite): BearingLayout;
	resolve(
		layout: BearingLayout,
		connections: readonly FittedConnection[],
		site: StructureSite
	): StructuralLoadCase;
}>;

export const bodyLoadJointId = (body: string) => `body/${body}`;

export const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());

/** Splits the nominal cell load evenly over the load joints of every occupied cell. */
export function cellLoads(layout: BearingLayout): JointLoad[] {
	const loads = new Map<string, number>();
	for (const joints of layout.cellJoints.values())
		for (const joint of joints)
			loads.set(joint, (loads.get(joint) ?? 0) + defaults.cellLoadKN / joints.length);
	return [...loads].map(([joint, forceKN]) => ({ joint, forceKN }));
}
