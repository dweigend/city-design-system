import type { PolarFrameParameters } from './physical-parameters';
import { isFiniteVector, type Vec3 } from '../../core/geometry';
import { buildBodyFrame, type BodyFrameParameters } from '../../domain/module-body';
import type { BodyState } from './body-state';
import {
	applyPhysicalChange,
	bodyFrameOf,
	bodyModelVersion,
	physicalInvalid,
	physicalPorts,
	type Versioned
} from './physical-body-ops';
import type { BodyOperation } from './body-access';

const zero = /* Exact arithmetic: identity elevation, yaw or phase offset. */ 0;
const one = /* Exact arithmetic: identity angle scale and minimum denominator. */ 1;
const half = /* Exact arithmetic: midpoint of the unit interval. */ 0.5;
const isArray = (value: unknown): boolean => Array.isArray(value);
export function readPolarOffset(radiusM: number, angleRad: number, riseM = zero): Vec3 {
	return [radiusM * Math.cos(angleRad), radiusM * Math.sin(angleRad), riseM];
}

export function readTwistYaw(fraction: number, sweepRad: number, phase = zero) {
	return (fraction - half + phase) * sweepRad;
}

export function buildPolarFrames(params: PolarFrameParameters): BodyFrameParameters[] {
	const { members, parent, radiusM, startRad, stepRad, yawScale = one, twistRad = zero } = params;
	if (
		!isArray(members) ||
		!members.length ||
		!parent ||
		![radiusM, startRad, stepRad, yawScale, twistRad].every(Number.isFinite) ||
		radiusM < 0
	)
		throw new RangeError('Polar placement requires members and finite angles, twist and radius');
	const indices = Math.max(one, members.length - one);
	return members.map(({ frame, pivotM, angleRad, riseM }, i) => {
		const angle = angleRad ?? startRad + i * stepRad;
		const offsetM = readPolarOffset(radiusM, angle, riseM);
		const yawRad =
			angle * yawScale + readTwistYaw(members.length === one ? half : i / indices, twistRad);
		if (!frame || !isFiniteVector(offsetM, 3) || !Number.isFinite(yawRad))
			throw new RangeError('Polar member requires an identity and a finite pose');
		return { frame, parent, pivotM, offsetM, yawRad };
	});
}

function addPolarFrames(state: BodyState, params: PolarFrameParameters): BodyState {
	const parent = bodyFrameOf(state, params.parent);
	if (!parent) throw new RangeError(`Unknown polar parent ${params.parent}`);
	const frames = new Map(state.frames);
	const polar = [];
	for (const spec of buildPolarFrames(params)) {
		if (frames.has(spec.frame)) throw new RangeError(`Duplicate frame ${spec.frame}`);
		const pose = buildBodyFrame(spec, parent);
		frames.set(spec.frame, pose);
		polar.push(pose);
	}
	return { ...state, frames, polarFrames: [...(state.polarFrames ?? []), ...polar] };
}

export const polarFrameOp = {
	id: 'body-polar' as const,
	version: '1',
	...physicalPorts,
	bodyAccess: () => ({ reads: [], writes: [] }),
	run(state, params) {
		if (params?.version !== bodyModelVersion)
			return physicalInvalid('Expected polar frame parameters');
		return applyPhysicalChange(() => addPolarFrames(state, params));
	}
} satisfies BodyOperation<BodyState, BodyState, Versioned<PolarFrameParameters>>;
