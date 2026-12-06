import { defaults } from '../../../config/module-body';
import {
	dotProduct,
	isConvexCounterclockwise,
	isFiniteVector,
	isSimpleRing,
	measureOffsetDot,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readLoopNormal } from '../address-space';
import type { Plane } from '../city-volume';
import type { BodyPatch } from './body';
import type { FaceLoops } from './physical-body';
import { faceCoordinates, joinedRingFaces } from './physical-face';
import { cutGridM, quantizeCut, readMaterialPlanes } from './prism-material';

export type PrismCutParameters = Readonly<{
	/** Original or current host face key. */
	face: string;
	/** Convex opening ring in world metres. Winding is normalized using the host face. */
	rimM: readonly Vec3[];
	/** Inward direction. Defaults to the negated entry normal. */
	direction?: Vec3;
	marginM?: number;
}> &
	(
		| (Readonly<{ mode: 'sink' }> & (Readonly<{ depthM: number }> | Readonly<{ cap: Plane }>))
		| Readonly<{ mode: 'pierce'; exit: string }>
	);

const reverse = /* Exact arithmetic: reverse orientation. */ -1;
const xyz = /* Exact arithmetic: XYZ tuple size. */ 3;

const isArray = (value: unknown): boolean => Array.isArray(value);

function validateRim(rim: readonly Vec3[], entry: BodyPatch) {
	if (
		!isArray(rim) ||
		!rim.every(
			(point) =>
				isFiniteVector(point, xyz) &&
				quantizeCut(measureOffsetDot(entry.normal, entry.inset[0], point)) === 0
		)
	)
		throw new RangeError('Cutter rim must lie on the entry face');
	const project = faceCoordinates(entry.inset, entry.normal);
	const ring = rim.map((point) => project(point).map(quantizeCut) as unknown as Vec2);
	if (!isSimpleRing(ring)) throw new RangeError('Cutter rim must be a simple convex polygon');
	if (isConvexCounterclockwise(ring)) return rim;
	if (isConvexCounterclockwise(ring.toReversed())) return rim.toReversed();
	throw new RangeError('Cutter rim must be convex');
}

function farRing(
	rim: readonly Vec3[],
	direction: Vec3,
	spec: PrismCutParameters,
	exit?: BodyPatch
) {
	if (spec.mode === 'sink' && 'depthM' in spec) {
		const depth = spec.depthM;
		if (!Number.isFinite(depth) || depth <= cutGridM)
			throw new RangeError('Cut depth must be positive');
		return rim.map((point) => sum(point, scaled(direction, depth)));
	}
	const cap =
		spec.mode === 'sink' ? spec.cap : exit && { normal: exit.normal, origin: exit.inset[0] };
	if (!cap) throw new RangeError('Pierce requires a distinct exit face');
	const rate = dotProduct(cap.normal, direction);
	if (quantizeCut(rate) <= 0) throw new RangeError('Cutter direction does not reach its end plane');
	return rim.map((point) => {
		const advance = measureOffsetDot(cap.normal, point, cap.origin) / rate;
		if (quantizeCut(advance) <= 0) throw new RangeError('Cutter ends behind its entry');
		return sum(point, scaled(direction, advance));
	});
}

function assertWeb(
	envelope: FaceLoops,
	end: readonly Vec3[],
	rim: readonly Vec3[],
	entry: BodyPatch,
	exit: BodyPatch | undefined,
	margin: number
) {
	for (const { origin, normal } of readMaterialPlanes(envelope)) {
		const on = (point: Vec3) => quantizeCut(measureOffsetDot(normal, origin, point)) === 0;
		const onEntry = entry.inset.every(on);
		const onExit = exit?.inset.every(on);
		const points = [...(onEntry ? [] : rim), ...(onExit ? [] : end)];
		const minimum = onEntry || onExit ? cutGridM : margin;
		if (points.some((point) => quantizeCut(measureOffsetDot(normal, origin, point) + minimum) > 0))
			throw new RangeError('Cutter breaks through an unnamed face or violates the remaining web');
	}
}

export function readPrismPath(
	spec: PrismCutParameters,
	envelope: FaceLoops,
	entry: BodyPatch,
	exit?: BodyPatch
) {
	const margin = spec.marginM ?? defaults.hollowMarginM;
	if (!Number.isFinite(margin) || margin < cutGridM)
		throw new RangeError('Cut margin must be positive');
	const direction = unitVector(spec.direction ?? scaled(entry.normal, reverse));
	if (quantizeCut(dotProduct(entry.normal, direction)) >= 0)
		throw new RangeError('Cutter direction must enter the host');
	const rim = validateRim(spec.rimM, entry);
	const end = farRing(rim, direction, spec, exit);
	assertWeb(envelope, end, rim, entry, exit, margin);
	const [front, back, ...sides] = joinedRingFaces(rim, end);
	const hole = (face: readonly Vec3[], host: BodyPatch) =>
		dotProduct(readLoopNormal(face), host.normal) > 0 ? face.toReversed() : face;
	return {
		margin,
		voidFaces: [front, back, ...sides],
		front: hole(front, entry),
		back: exit ? hole(back, exit) : undefined,
		pocket: [...sides, ...(exit ? [] : [back])]
	};
}
