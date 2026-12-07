import type { Vec3 } from '../../core/geometry';
import type { AddressSpace } from '../address-space';
import type { CutPortRecord, ModuleBody, ModulePort, Occupancy, PortRef } from '../module-body';

export type ConnectionKind = 'collar' | 'gangway';
export type ConnectionRole = 'passage' | 'load';
export type PortPair = readonly [ModulePort, ModulePort];

export type ConnectionSpec = Readonly<{
	id: string;
	kind: ConnectionKind;
	ends: readonly [PortRef, PortRef];
	source: 'placed' | 'suggested';
}>;

export type ConnectionGeometry = Readonly<{ from: readonly Vec3[]; to: readonly Vec3[] }>;

export type FitResult =
	| (Readonly<{ fits: true; role: ConnectionRole }> & ConnectionGeometry)
	| Readonly<{ fits: false; reason: string }>;

export type FittedConnection = Readonly<{
	spec: ConnectionSpec;
	fit: Extract<FitResult, { fits: true }>;
}>;

export type ConnectionSite = Readonly<{
	site: Readonly<{ space: AddressSpace }>;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
	cutPorts?: readonly CutPortRecord[];
	occupiedPorts?: readonly PortRef[];
}>;

export type ConnectionType = Readonly<{
	id: ConnectionKind;
	role: ConnectionRole | ((ports: PortPair) => ConnectionRole);
	pairs(site: ConnectionSite): readonly PortPair[];
	build(ports: PortPair, site: ConnectionSite): ConnectionGeometry | string;
	clearance?(
		ports: PortPair,
		geometry: ConnectionGeometry,
		site: ConnectionSite
	): string | undefined;
}>;
