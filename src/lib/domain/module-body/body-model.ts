import type { Vec2, Vec3 } from '../../core/geometry';
import type { PortRef } from './body';

/** A face in its body's stable address space. */
export type BodyFaceRef = Readonly<{ body: string; face: string }>;

/** Local shape applied to the occupied slots of one module. */
export type BodyPlacementParameters = Readonly<{
	body: string;
	frame: string;
	profile: 'cell-union' | 'box' | 'faceted-round';
	fill: Vec3;
	setbackM: number;
}>;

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
}>;

/** Plates around the pre-attachment extent of the selected core bodies. */
export type BodyShellParameters = Readonly<{
	body: string;
	core: readonly [string, ...string[]];
	frame: string;
	offsetM: number;
	thicknessM: number;
	facets: number;
}>;

/** Through-opening described by a simple ring in the host face's UV plane. */
export type BodyOpeningParameters = Readonly<{
	host: BodyFaceRef;
	kind: 'window' | 'door' | 'vent';
	loopM: readonly Vec2[];
}>;

/** Original aperture identity and its unique surviving face, or its rejection. */
export type CutPortRecord = Readonly<{
	source: PortRef;
	sourceFace: BodyFaceRef;
	cut: string;
}> &
	(Readonly<{ status: 'kept'; face: BodyFaceRef }> | Readonly<{ status: 'rejected' }>);
