import { defaults } from '../../../config/module-body';
import { displacement, isFiniteVector, sum, type Vec3 } from '../../core/geometry';
import { moveObjectPort, type PortFrame } from '../../core/object';
import { moduleInsetM, type ModuleBody, type ModulePort } from './body';
import type { BodyFrameParameters } from './body-model';

const zero = /* Exact arithmetic: the identity yaw and the zero components of a horizontal vector. */ 0;
const origin: Vec3 = /* Exact arithmetic: origin of the reserved world frame. */ [0, 0, 0];
const up: Vec3 = /* Exact arithmetic: yaw preserves the Z basis. */ [0, 0, 1];

/** A composed rigid transform from local metres to world metres. */
export type ResolvedBodyFrame = Readonly<{ frame: string; originM: Vec3; yawRad: number }>;

export const worldBodyFrame: ResolvedBodyFrame = { frame: 'world', originM: origin, yawRad: zero };

export function rotateBodyDirection([x, y, z]: Vec3, yaw: number): Vec3 {
	if (yaw === zero) return [x, y, z];
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	return [c * x - s * y, s * x + c * y, z];
}

export function readBodyFramePoint(frame: ResolvedBodyFrame, point: Vec3): Vec3 {
	return sum(frame.originM, rotateBodyDirection(point, frame.yawRad));
}

export function isIdentityBodyFrame(frame: ResolvedBodyFrame) {
	return frame.yawRad === zero && frame.originM.every((value) => value === zero);
}

/** Composes around the child pivot in parent metres, translating after the local turn. */
export function resolveBodyFrame(
	{ frame, parent, pivotM, offsetM, yawRad }: BodyFrameParameters,
	base: ResolvedBodyFrame
): ResolvedBodyFrame {
	if (
		typeof frame !== 'string' ||
		!frame ||
		frame === worldBodyFrame.frame ||
		parent === frame ||
		parent !== base.frame
	)
		throw new RangeError(`Invalid body frame ${frame} or parent ${parent}`);
	if (!Number.isFinite(yawRad) || !isFiniteVector(pivotM, 3) || !isFiniteVector(offsetM, 3))
		throw new RangeError(`Frame ${frame} requires a finite pivot, offset and yaw`);
	const originM = readBodyFramePoint(
		base,
		sum(displacement(rotateBodyDirection(pivotM, yawRad), pivotM), offsetM)
	);
	const yaw = base.yawRad + yawRad;
	if (!isFiniteVector(originM, 3) || !Number.isFinite(yaw))
		throw new RangeError(`Frame ${frame} exceeds finite world coordinates`);
	return { frame, originM, yawRad: yaw };
}

export function placeBodyPort(port: ModulePort, frame: ResolvedBodyFrame) {
	const c = Math.cos(frame.yawRad);
	const s = Math.sin(frame.yawRad);
	const basis: PortFrame = { origin: frame.originM, u: [c, s, zero], v: [-s, c, zero], normal: up };
	return moveObjectPort(port, basis);
}

/** Inspector ranges for yaw in degrees and horizontal offset in metres. */
export const bodyFrameRanges = Object.freeze({
	yawDeg: {
		default: zero,
		min: -defaults.frameYawLimitDeg,
		max: defaults.frameYawLimitDeg,
		step: defaults.frameYawStepDeg
	},
	offsetM: {
		default: zero,
		min: -defaults.frameOffsetLimitM,
		max: defaults.frameOffsetLimitM,
		step: defaults.frameOffsetStepM
	}
});

/** Whether a body has physical placement in a named frame. */
export function hasLocalBodyFrame({ placement }: ModuleBody) {
	return placement !== undefined && placement.frame !== worldBodyFrame.frame;
}

/** Greatest vertical gap bridged by a direct bearing between two inset faces. */
export const directBearingGapM = moduleInsetM + moduleInsetM + defaults.bodyPlacementToleranceM;
