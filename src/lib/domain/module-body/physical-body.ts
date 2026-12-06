import type { Vec3 } from '../../core/geometry';

export type FaceLoops = readonly (readonly Vec3[])[];

export type PhysicalBody = Readonly<{
	free?: 'ground' | 'attached';
	/** The uncut convex envelope. Only present for single convex shapes. */
	envelope?: FaceLoops;
	/** Local convex envelopes of folded panels, keyed by their two exposed skins. */
	panels?: readonly Readonly<{ skins: readonly string[]; envelope: FaceLoops }>[];
	/** Convex pieces of the current material, with outward winding. */
	pieces: readonly FaceLoops[];
	/** Voids removed from the original envelope, including their minimum web. */
	voids?: readonly Readonly<{ id: string; faces: FaceLoops; marginM: number }>[];
}>;
