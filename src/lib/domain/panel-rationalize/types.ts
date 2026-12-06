import type { Vec2 } from '../../core/geometry';

export type PanelProfile = {
	readonly id: string;
	readonly boundary: readonly Vec2[];
	readonly openings?: readonly (readonly Vec2[])[];
	readonly role?: string;
};

export type PanelArchetypeOptions = {
	readonly lengthToleranceM?: number;
	readonly angleToleranceRad?: number;
	readonly maxArchetypes?: number;
	readonly allowMirror?: boolean;
};

export type PanelAssignment = {
	readonly archetypeId: string;
	/** Index of the member boundary vertex corresponding to representative vertex zero. */
	readonly cyclicShift: number;
	/** Whether to traverse the member vertices in reverse from cyclicShift. */
	readonly reversed: boolean;
	/** Whether to reflect the representative across its local X axis before rotating. */
	readonly mirrored: boolean;
	/** Signed best-fit rigid rotation (radians) aligning the centered representative vertices onto the member. */
	readonly rotationRad: number;
	readonly maxEdgeLengthDeviationM: number;
	readonly maxAngleDeviationRad: number;
};

export type PanelArchetype = {
	readonly id: string;
	readonly representative: PanelProfile;
	readonly memberPanelIds: readonly string[];
	readonly count: number;
	readonly maxEdgeLengthDeviationM: number;
	readonly maxAngleDeviationRad: number;
};

export type UnassignedPanel = {
	readonly panelId: string;
	readonly code: 'invalid-id' | 'duplicate-id' | 'invalid-profile' | 'archetype-limit';
};

export type PanelArchetypeResult =
	| { readonly ok: false; readonly code: 'invalid-options' }
	| {
			readonly ok: true;
			readonly archetypes: readonly PanelArchetype[];
			readonly assignments: ReadonlyMap<string, PanelAssignment>;
			readonly unassigned: readonly UnassignedPanel[];
	  };
