import type { Vec3 } from '../../core/geometry';
import type { PortRef, PrismCutParameters } from '../../domain/module-body';

export type BodyBearingParameters = Readonly<{
	seat: PortRef;
	bearing: PortRef;
	/** Axis of the cantilever and optional maximum ratio. Suspension is vertical. */
	axis?: readonly [number, number];
	maxRatio?: number;
}>;

export const hollowKinds = ['court', 'shaft', 'passage', 'arch', 'recess'] as const;
export type HollowKind = (typeof hollowKinds)[number];
export type HollowParameters = Readonly<{
	body: string;
	kind: HollowKind;
	cut: PrismCutParameters;
}>;

export type PolarFrameParameters = Readonly<{
	parent: string;
	members: readonly Readonly<{ frame: string; pivotM: Vec3; angleRad?: number; riseM?: number }>[];
	radiusM: number;
	startRad: number;
	stepRad: number;
	yawScale?: number;
	twistRad?: number;
}>;
