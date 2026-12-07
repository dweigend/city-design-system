import type { Vec2, Vec3 } from '../../core/geometry';
import type { ObjectPort } from '../../core/object';
import type { MovementNode } from '../../domain/movement-network';

/** Roles of city ports. Only people, water and energy are matched in this revision. */
export type CityPortRole =
	'people' | 'water' | 'energy' | 'food' | 'material' | 'structural' | 'dock';

/** The three roles with physical sections and route assembly. */
export type VerticalRole = Extract<CityPortRole, 'people' | 'water' | 'energy'>;

/** Spatial obstruction with a counterclockwise convex outline and vertical limits in meters. */
export type VerticalSolid = Readonly<{
	id: string;
	outline: readonly Vec2[];
	bottom: number;
	top: number;
	/** Optional affine swept section within the conservative vertical envelope. */
	slope?: Readonly<{ origin: Vec2; gradient: Vec2; bottom: number; top: number }>;
}>;

/** Authored terminal and committed circulation data on an occupied face. */
export type BuildingPort = Readonly<{
	id: string;
	object: ObjectPort<VerticalRole>;
	cellId: string;
	side: number;
	datumIndex: number;
	state: 'exposed' | 'blocked';
	access:
		| Readonly<{ kind: 'people'; ground: MovementNode; via: readonly Vec3[] }>
		| Readonly<{ kind: 'service'; direction: 'out' | 'in'; riser: readonly Vec3[] }>;
}>;

/** Physical section relative to an endpoint's deck plane or pipe axis. */
export type VerticalSection =
	| Readonly<{ kind: 'people'; widthM: number; heightM: number; slabM: number; wallM: number }>
	| Readonly<{ kind: 'pipe'; diameterM: number; clearanceM: number }>;

/** A committed pair, measured centerline and the exact bounding section used for clearance. */
export type VerticalSpan = Readonly<{
	id: string;
	role: VerticalRole;
	ports: readonly [BuildingPort, BuildingPort];
	centerline: readonly [Vec3, Vec3];
	section: VerticalSection;
	sweep: VerticalSolid;
}>;

/** Face-local rectangular opening committed at one named socket. */
export type PortOpening = Readonly<{
	id: string;
	owner: string;
	cellId: string;
	side: number;
	origin: Vec3;
	leftM: number;
	rightM: number;
	bottomM: number;
	topM: number;
}>;
