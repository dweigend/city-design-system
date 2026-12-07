import type { Vec2, Vec3 } from '../../lib/core/geometry';
import type {
	ModuleBody,
	ModuleInfrastructurePort,
	WaterStorage
} from '../../lib/domain/module-body';

/** The two systems the chapter lays on the city. */
export type SupplyKind = 'water' | 'power';

/** One conduit of a system, drawn toward its store. `outletM` is the conduit length from its
 * last point to the store, so pulses on neighboring conduits stay in one train. */
export type SupplyBranch = Readonly<{
	id: string;
	role: 'riser' | 'stub' | 'lane' | 'trunk';
	points: readonly Vec3[];
	lengthM: number;
	outletM: number;
}>;

/** A house as the network needs it: where its door is, which lane node it opens onto and how
 * high the roof above the door stands. World meters. */
export type SupplyHouse = Readonly<{
	index: number;
	nodeId: string | undefined;
	door: Vec2;
	roofZ: number;
	/** Resolved modules contribute live, passport-declared water interfaces. */
	modules?: readonly ModuleBody[];
}>;

/** Where a store stands on open ground and which lane node its main reaches. */
export type StoreSite = Readonly<{ nodeId: string; ground: Vec3 }>;

/** One system as a tree of conduits that all lead to one store. */
export type SupplySystem = Readonly<{
	kind: SupplyKind;
	site: StoreSite;
	branches: readonly SupplyBranch[];
	/** Indices of the houses the tree reaches. */
	served: readonly number[];
	/** Storage reachable from this water main, in house and passport order. */
	waterStorage?: readonly WaterStorage[];
	/** Passport-declared water apertures that reach the main. */
	waterPorts?: readonly ModuleInfrastructurePort[];
}>;
