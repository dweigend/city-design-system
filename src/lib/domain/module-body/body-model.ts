import type { Vec3 } from '../../core/geometry';
import type { PortRef } from './body';

/** A face in its body's stable address space. */
export type BodyFaceRef = Readonly<{ body: string; face: string }>;

/** Rigid transform from a named child frame to its parent. */
export type BodyFrameParameters = Readonly<{
	frame: string;
	parent: string;
	pivotM: Vec3;
	offsetM: Vec3;
	yawRad: number;
}>;

/** One guest pose and the ordered entry faces of its atomic cut. */
export type BodyInsertParameters = Readonly<{
	guest: string;
	hosts: readonly [BodyFaceRef, ...BodyFaceRef[]];
	depthM: number;
	clearanceM: number;
	mode: 'sink' | 'pierce';
	/** Authored convex-prism caps and, for through cuts, the exit face per host. */
	prism?: Readonly<{
		guestFace?: string;
		exits?: Readonly<Record<string, string>>;
	}>;
}>;

/** Plates around the pre-attachment extent of the selected core bodies. */
export type BodyShellParameters = Readonly<{
	body: string;
	core: readonly [string, ...string[]];
	frame: string;
	offsetM: number;
	thicknessM: number;
	facets: number;
	/** Rise of the rim above the tallest captured core. */
	rimM: number;
}>;

/** Kind of a through-opening in a host face. */
export type BodyOpeningKind = 'window' | 'door' | 'vent';

/** Original aperture identity and its unique surviving face, or its rejection. */
export type CutPortRecord = Readonly<{
	source: PortRef;
	sourceFace: BodyFaceRef;
	cut: string;
}> &
	(Readonly<{ status: 'kept'; face: BodyFaceRef }> | Readonly<{ status: 'rejected' }>);
