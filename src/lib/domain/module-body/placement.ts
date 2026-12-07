import { defaults } from '../../../config/module-body';
import {
	bounds,
	dotProduct,
	isFiniteVector,
	measureOffsetDot,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	cornerShift,
	distinct,
	readFacing,
	readPorts,
	type BodyPatch,
	type ModuleBody
} from './body';
import type { BodyPlacementParameters } from './placement-types';
import {
	isIdentityBodyFrame,
	placeBodyPort,
	readBodyFramePoint,
	rotateBodyDirection,
	worldBodyFrame,
	type ResolvedBodyFrame
} from './local-frame';
import { readLocalProfile } from './local-profile';

const tolerance = defaults.bodyPlacementToleranceM;
const axes = /* Exact arithmetic: XYZ indices. */ [0, 1, 2] as const;
const { bodyFillDefault, bodySetbackDefaultM } = defaults;

/** Inspector ranges for fill ratios and additional side setback in metres. */
export const bodyPlacementRanges = Object.freeze({
	fill: Object.freeze({
		default: bodyFillDefault,
		min: defaults.bodyFillMin,
		max: bodyFillDefault,
		step: defaults.bodyFillStep
	}),
	setbackM: Object.freeze({
		default: bodySetbackDefaultM,
		min: bodySetbackDefaultM,
		max: defaults.bodySetbackMaxM,
		step: defaults.bodySetbackStepM
	})
});

/** The fixed recipe defaults shared by explicit placement and the inspector. */
export const bodyPlacementDefaults = Object.freeze({
	frame: 'world',
	profile: 'cell-union',
	fill: Object.freeze([bodyFillDefault, bodyFillDefault, bodyFillDefault] as const),
	setbackM: bodySetbackDefaultM
} satisfies Omit<BodyPlacementParameters, 'body'>);

function insidePlanes(points: readonly Vec3[], sides: readonly BodyPatch[], resolved = false) {
	return sides.every(({ normal, loop, inset }) =>
		points.every(
			(point) => measureOffsetDot(normal, (resolved ? inset : loop)[0], point) <= tolerance
		)
	);
}

function scaleProfile(patches: readonly BodyPatch[], center: Vec3, fill: Vec3) {
	return patches.map((patch): BodyPatch => ({
		...patch,
		normal: unitVector(axes.map((i) => patch.normal[i] / fill[i]) as unknown as Vec3),
		inset: patch.inset.map(
			(point) => axes.map((i) => center[i] + (point[i] - center[i]) * fill[i]) as unknown as Vec3
		)
	}));
}

function insetSides(patches: readonly BodyPatch[], setbackM: number) {
	if (setbackM === bodySetbackDefaultM) return patches;
	const normals = new Map<string, Vec3[]>();
	for (const { vertices, normal } of patches)
		for (const vertex of vertices) {
			const list = normals.get(vertex);
			if (list) list.push(normal);
			else normals.set(vertex, [normal]);
		}
	const distance = (normal: Vec3) =>
		readFacing(normal) === 'side' ? setbackM : bodySetbackDefaultM;
	const shifts = new Map(
		[...normals].map(([key, found]) => [key, cornerShift(distinct(found), distance)])
	);
	return patches.map((patch) => ({
		...patch,
		inset: patch.inset.map((point, i) =>
			sum(point, required(shifts.get(patch.vertices[i]), 'body corner shift'))
		)
	}));
}

function validFace({ inset, normal, vertices, triangles }: BodyPatch) {
	return (
		inset.every((point) => Math.abs(measureOffsetDot(normal, inset[0], point)) <= tolerance) &&
		triangles.every(
			(triangle) =>
				dotProduct(
					normal,
					readLoopAreaVector(triangle.map((key) => inset[vertices.indexOf(key)]))
				) >
				tolerance * tolerance
		)
	);
}

function validatePlacement(body: ModuleBody, placement: BodyPlacementParameters) {
	const { fill, setbackM, seating } = placement;
	if (seating !== undefined && seating !== 'foundation' && seating !== 'centered')
		throw new RangeError('Expected foundation or centered body seating');
	if (placement.body !== body.id) throw new RangeError('Body placement owner mismatch');
	if (
		!isFiniteVector(fill, axes.length) ||
		!fill.every((ratio) => ratio > 0 && ratio <= bodyFillDefault)
	)
		throw new RangeError('Fill ratios must be positive and at most one.');
	if (!Number.isFinite(setbackM) || setbackM < bodySetbackDefaultM)
		throw new RangeError('Setback must be finite and nonnegative.');
}

function seatProfile(fitted: readonly BodyPatch[], heightFill: number, foundationZ?: number) {
	if (foundationZ === undefined) return fitted;
	const { min, max } = required(bounds(fitted.flatMap(({ inset }) => inset)), 'fitted body bounds');
	const baseZ = min[2];
	if (foundationZ === baseZ) return fitted;
	// Keep the full-height cap at its original elevation so the stock rest above it survives.
	const zScale =
		heightFill === bodyFillDefault ? (max[2] - foundationZ) / (max[2] - baseZ) : bodyFillDefault;
	return fitted.map((patch): BodyPatch => {
		const [x, y, z] = patch.normal;
		return {
			...patch,
			normal: zScale === bodyFillDefault ? patch.normal : unitVector([x, y, z / zScale]),
			inset: patch.inset.map(([x, y, z]) => [x, y, foundationZ + (z - baseZ) * zScale])
		};
	});
}

/** Resolves a profile within its occupied slots. Convex support planes keep centred fill
 * and side setback inside the reserved volume. The identity keeps legacy geometry. */
function fitLocalBody(
	body: ModuleBody,
	placement: BodyPlacementParameters,
	foundationZ?: number
): ModuleBody {
	validatePlacement(body, placement);
	const { fill, setbackM, profile } = placement;
	if (
		profile === bodyPlacementDefaults.profile &&
		fill.every((ratio) => ratio === bodyFillDefault) &&
		setbackM === bodySetbackDefaultM
	)
		return body;

	const slotPoints = body.patches.flatMap(({ loop }) => loop);
	const extent = bounds(slotPoints);
	if (!extent || !insidePlanes(slotPoints, body.patches))
		throw new RangeError('Partial fill requires a convex cell union.');
	const center = scaled(sum(extent.min, extent.max), /* Exact arithmetic: midpoint weight. */ 0.5);
	const fitted = insetSides(scaleProfile(readLocalProfile(body, profile), center, fill), setbackM);
	const patches = seatProfile(fitted, fill[2], foundationZ);
	const points = patches.flatMap(({ inset }) => inset);
	if (
		!patches.every(validFace) ||
		!insidePlanes(points, patches, true) ||
		!insidePlanes(points, body.patches)
	)
		throw new RangeError('Fill and setback collapse a face or cross a slot boundary.');
	return { ...body, placement, patches, ports: readPorts({ id: body.id, patches }) };
}

/** Fits in the nominal grid before moving physical surfaces and apertures together. */
export function fitModuleBody(
	body: ModuleBody,
	placement: BodyPlacementParameters,
	frame: ResolvedBodyFrame = worldBodyFrame,
	foundationZ?: number
): ModuleBody {
	if (placement.frame !== frame.frame)
		throw new RangeError(`Unknown placement frame ${placement.frame}`);
	const seat =
		placement.seating !== 'centered' && frame.originM[2] === worldBodyFrame.originM[2]
			? foundationZ
			: undefined;
	if (isIdentityBodyFrame(frame))
		return fitLocalBody(body, { ...placement, frame: worldBodyFrame.frame }, seat);
	const local = fitLocalBody(body, placement, seat);
	const patches = local.patches.map((patch): BodyPatch => ({
		...patch,
		normal: rotateBodyDirection(patch.normal, frame.yawRad),
		inset: patch.inset.map((point) => readBodyFramePoint(frame, point))
	}));
	return {
		...local,
		placement,
		patches,
		ports: local.ports.map((port) => placeBodyPort(port, frame))
	};
}
