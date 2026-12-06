import type { AddressSpace } from '../address-space';

export type BuildingRights = readonly (readonly string[])[];

export type ModuleSite = Readonly<{
	space: AddressSpace;
	rights: BuildingRights;
	lattice?: Readonly<{ nodes: readonly Readonly<{ id: string; foundationFoot?: boolean }>[] }>;
	/** Opaque passport data passed through by the site owner. */
	passport?: unknown;
}>;

/** Service connection addressed on a module independently of its occupied cells. */
export type InfrastructurePort = Readonly<{
	id: string;
	socket: string;
	service: 'water' | 'energy';
	direction: 'in' | 'out' | 'bidirectional';
	capacity?: Readonly<{ value: number; unit: 'm³/h' | 'kW' }>;
}>;

/** Optional module inventory and service interfaces, also usable at roof or below grade. */
export type ModulePassport = Readonly<{
	infrastructure?: Readonly<{
		ports: readonly InfrastructurePort[];
		storage?: readonly Readonly<{
			id: string;
			kind: 'basin' | 'tank' | 'battery';
			capacity: number;
			unit: 'm³' | 'kWh';
			ports: readonly string[];
			/** Interior water depth for a basin whose geometry derives from its storage. */
			depthM?: number;
		}>[];
	}>;
	metadata?: unknown;
	/** Stable volume addresses assigned to this module body. */
	volumeAddresses?: readonly string[];
}>;

/** A versioned site-wide collection can coexist with the opaque site passport hook. */
export type ModulePassportRegister<VolumeRegister = unknown> = Readonly<{
	version: 'module-passports/1';
	bodies: Readonly<Record<string, ModulePassport>>;
	volumes?: VolumeRegister;
}>;

/** Reads a module's typed passport from a site carrying a versioned register. */
export function readModulePassport(
	site: Pick<ModuleSite, 'passport'>,
	body: string
): ModulePassport | undefined {
	const passport = site.passport as Partial<ModulePassportRegister> | undefined;
	return passport?.version === 'module-passports/1' &&
		passport.bodies &&
		Object.hasOwn(passport.bodies, body)
		? passport.bodies[body]
		: undefined;
}
