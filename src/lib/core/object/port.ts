import { defaults } from '../../../config/object';
import {
	crossProduct,
	isConvexCounterclockwise,
	isFiniteVector,
	isSimpleRing,
	scaled,
	sum,
	type Vec2,
	type Vec3
} from '../geometry';

/** Revision of the rigid object port and its aperture coordinates. */
export const objectPortVersion = 'object-port/1';

/** Rigid metric frame. U × V points out of the owner, along normal. */
export type PortFrame = Readonly<{ origin: Vec3; u: Vec3; v: Vec3; normal: Vec3 }>;

/** Owner-local socket name, caller-defined role and convex CCW aperture in frame meters. */
export type ObjectPort<Role> = Readonly<{
	version: typeof objectPortVersion;
	owner: string;
	socket: string;
	role: Role;
	frame: PortFrame;
	aperture: readonly Vec2[];
}>;

function xyz(point: Vec3): Vec3 {
	if (!isFiniteVector(point, 3)) throw new RangeError('Expected finite port XYZ coordinates');
	return Object.freeze([point[0], point[1], point[2]]);
}

function rigidFrame({ origin, u, v, normal }: PortFrame): PortFrame {
	const frame = { origin: xyz(origin), u: xyz(u), v: xyz(v), normal: xyz(normal) };
	const tolerance = defaults.unitNormalLengthToleranceRatio;
	if (
		[frame.u, frame.v, frame.normal].some(
			(axis) => Math.abs(Math.hypot(...axis) - 1) > tolerance
		) ||
		Math.hypot(...crossProduct(frame.u, frame.v).map((value, i) => value - frame.normal[i])) >
			tolerance
	)
		throw new RangeError('Port requires a right-handed orthonormal frame');
	return Object.freeze(frame);
}

/** Validates revision, address, frame and aperture. Returns a detached frozen geometry record.
 * The caller owns validation and immutability of its role value. Invalid geometry throws RangeError. */
export function createObjectPort<Role>(input: ObjectPort<Role>): ObjectPort<Role> {
	if (input.version !== objectPortVersion || !input.owner || !input.socket)
		throw new RangeError('Invalid object port revision or address');
	const aperture = input.aperture.map((point): Vec2 => {
		if (!isFiniteVector(point, 2)) throw new RangeError('Expected finite aperture UV coordinates');
		return Object.freeze([point[0], point[1]]);
	});
	if (!isSimpleRing(aperture) || !isConvexCounterclockwise(aperture))
		throw new RangeError('Expected a convex counterclockwise aperture');
	return Object.freeze({
		...input,
		frame: rigidFrame(input.frame),
		aperture: Object.freeze(aperture)
	});
}

/** Evaluates metric UV coordinates in the supplied frame. The returned XYZ tuple is detached. */
export function readPortPoint({ origin, u, v }: PortFrame, [x, y]: Vec2): Vec3 {
	return sum(origin, sum(scaled(u, x), scaled(v, y)));
}

/** Places a local port in a second rigid frame, preserving its address and aperture. */
export function moveObjectPort<Role>(
	port: ObjectPort<Role>,
	placement: PortFrame
): ObjectPort<Role> {
	const frame = rigidFrame(placement);
	const vector = ([x, y, z]: Vec3) =>
		sum(scaled(frame.u, x), sum(scaled(frame.v, y), scaled(frame.normal, z)));
	return createObjectPort({
		...port,
		frame: {
			origin: sum(frame.origin, vector(port.frame.origin)),
			u: vector(port.frame.u),
			v: vector(port.frame.v),
			normal: vector(port.frame.normal)
		}
	});
}
