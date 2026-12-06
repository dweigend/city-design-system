import type { Vec3 } from '../../core/geometry';
import type { CellRef, FacePatch } from '../address-space';

/** An outer face of a module body: the nominal loop and the resolved surface loop. */
export type BodyPatch = FacePatch &
	Readonly<{
		cell: CellRef | null;
		inset: readonly Vec3[];
		physical?: Readonly<{
			source: string;
			cut: string;
			opening?: string;
			outerCycle?: string;
			holeCycles?: readonly string[];
			pocket?: true;
		}>;
		holes?: readonly (readonly Vec3[])[];
		/** Physical triangles for a remnant whose additional vertices are not nominal cell joints. */
		trianglesM?: readonly (readonly [Vec3, Vec3, Vec3])[];
	}>;
