import { readPortPoint } from '../../core/object';
import { defaults } from '../../../config/variant-acceptance';
import { bounds, dotProduct, isSimpleRing, measurePolygon, type Vec3 } from '../../core/geometry';
import { faceKey, failed, type Measurements } from './context';
import { insideOrOn, plane, sameBoundary, section } from './measurement-geometry';
import { sink } from './sink-presence';
import { shell } from './shell-presence';
import type { AcceptanceFailure, PresenceOperation } from './types';

type Check<Op extends PresenceOperation> = (
	operation: Op,
	context: Measurements
) => AcceptanceFailure[];

const pierce: Check<Extract<PresenceOperation, { kind: 'pierce' }>> = (operation, context) => {
	const { id, guest, openings } = operation;
	if (!openings.length)
		return [failed('presence:pierce', [id], 'Pierce declares no exit openings')];
	return openings.flatMap((openingId) => {
		const opening = context.openings.find((candidate) => candidate.id === openingId);
		if (!opening?.plane || opening.kind !== 'pierce' || opening.host.body === guest)
			return [failed('presence:pierce', [id, openingId], 'Pierce has no resolved exit opening')];
		const exit = opening.plane;
		const rim = opening.rimM.map(exit.project);
		const epsilon = defaults.geometryToleranceM;
		const hostKey = faceKey(opening.host);
		const aperture = context.bodyFaces
			.get(opening.host.body)
			?.some(
				(face) =>
					(faceKey(face.id) === hostKey || faceKey(face.source) === hostKey) &&
					face.outerM.every((point) => Math.abs(exit.depth(point)) <= epsilon) &&
					face.holesM.some(
						(hole) =>
							sameBoundary(hole.map(exit.project), rim) &&
							hole.every((point) => Math.abs(exit.depth(point)) <= epsilon)
					)
			);
		if (!aperture)
			return [failed('presence:pierce', [id, openingId], 'Host has no cut for the exit opening')];
		const extensions = context.solids.flatMap((solid) => {
			if (solid.body !== guest) return [];
			const depths = solid.points.map(exit.depth);
			if (Math.min(...depths) >= -epsilon || Math.max(...depths) <= epsilon) return [];
			const crossSection = section(solid, exit);
			return measurePolygon(crossSection).area > epsilon ** 2 &&
				crossSection.every((point) => insideOrOn(point, rim, epsilon))
				? [Math.max(...depths)]
				: [];
		});
		const protrusion = Math.max(0, ...extensions);
		return protrusion >= defaults.pierceProtrusionM
			? []
			: [
					failed(
						'presence:pierce',
						[id, openingId],
						'Guest protrusion past the cut falls short',
						protrusion
					)
				];
	});
};

const frame: Check<Extract<PresenceOperation, { kind: 'frame' }>> = (
	{ id, frame },
	{ input, faces }
) => {
	const value = input.frames?.find((candidate) => candidate.frame === frame);
	const moved = input.geometry.faces.filter((face) => face.frame === frame);
	if (
		!value ||
		!Number.isFinite(value.yawRad) ||
		!value.offsetM.every(Number.isFinite) ||
		(!input.frames?.some((candidate) => candidate.frame === value.parent) &&
			value.parent !== 'world') ||
		value.parent === frame ||
		!moved.length
	) {
		return [
			failed(
				'presence:frame',
				[id, frame],
				'Frame, its parent or its placed geometry is unresolved'
			)
		];
	}
	const turn = Math.abs(value.yawRad % (2 * Math.PI));
	const angle = Math.min(turn, 2 * Math.PI - turn);
	if (angle < defaults.frameYawRad && Math.hypot(...value.offsetM) < defaults.positionToleranceM)
		return [
			failed('presence:frame', [id, frame], 'Frame pose does not differ from its parent', angle)
		];
	const owners = new Set(moved.map(({ parent }) => parent));
	return input.geometry.ports.flatMap(({ owner, socket, frame: port, aperture }) => {
		if (!owners.has(owner)) return [];
		const face = faces.get(faceKey({ body: owner, face: socket }));
		if (face?.frame !== frame) return [];
		const host = plane(face.outerM);
		const outline = face.outerM.map(host.project);
		const epsilon = defaults.geometryToleranceM;
		const points = [port.origin, ...aperture.map((point) => readPortPoint(port, point))];
		const onFace = points.every(
			(point) =>
				Math.abs(host.depth(point)) <= epsilon && insideOrOn(host.project(point), outline, epsilon)
		);
		return onFace && dotProduct(host.normal, port.normal) >= 1 - defaults.parallelTolerance
			? []
			: [
					failed(
						'presence:frame',
						[id, owner, socket],
						'Port aperture or normal leaves its rotated face'
					)
				];
	});
};

type SpanOperation = Extract<PresenceOperation, { kind: 'canopy' | 'span' }>;

function meetsBearing(
	body: string,
	{ joint, patchM }: SpanOperation['bearings'][number],
	context: Measurements
) {
	const { input, isFounded, solids } = context;
	const epsilon = defaults.geometryToleranceM;
	const site = input.bear.graph.joints.find(({ id }) => id === joint);
	if (
		!site ||
		!input.bear.bodyJoints[body]?.includes(joint) ||
		!isFounded(joint) ||
		patchM.length < 3
	)
		return false;
	return solids
		.filter((solid) => solid.body === body)
		.some(({ facesM }) =>
			facesM.some((outer) => {
				const face = plane(outer);
				if (
					face.normal[2] >= /* Exact arithmetic: a bearing underside faces down. */ 0 ||
					!patchM.every((point) => Math.abs(face.depth(point)) <= epsilon)
				)
					return false;
				const outline = outer.map(face.project);
				const patch = patchM.map(face.project);
				return (
					isSimpleRing(patch) &&
					Math.abs(measurePolygon(patch).area) > epsilon ** 2 &&
					patch.every((point) => insideOrOn(point, outline, epsilon)) &&
					Math.abs(face.depth(site.position)) <= defaults.positionToleranceM &&
					insideOrOn(face.project(site.position), patch, defaults.positionToleranceM)
				);
			})
		);
}

const overhang: Check<SpanOperation> = ({ id, kind, body, axis, bearings }, context) => {
	const rule = `presence:${kind}`;
	const norm = Math.hypot(...axis);
	const points = context.solids
		.filter((solid) => solid.body === body)
		.flatMap((solid) => solid.points);
	if (!points.length || !bearings.length || !Number.isFinite(norm) || !norm)
		return [failed(rule, [id, body], 'Span has no body, bearing or measurement direction')];
	const invalid = bearings.filter((bearing) => !meetsBearing(body, bearing, context));
	if (invalid.length)
		return invalid.map(({ joint }) =>
			failed(rule, [id, body, joint], 'Bearing patch misses a founded contact on the body surface')
		);
	const project = ([x, y]: Vec3) => (x * axis[0] + y * axis[1]) / norm;
	const limits = points.map(project);
	const contacts = bearings.flatMap(({ patchM }) => patchM.map(project));
	const support = Math.max(...contacts) - Math.min(...contacts);
	if (support <= defaults.geometryToleranceM)
		return [failed(rule, [id, body], 'Span has no founded bearing width under its footprint')];
	const ratio =
		Math.max(
			Math.min(...contacts) - Math.min(...limits),
			Math.max(...limits) - Math.max(...contacts)
		) / support;
	return ratio <= defaults.cantileverSupportRatio
		? []
		: [failed(rule, [id, body], 'Cantilever exceeds the allowed ratio to its bearing span', ratio)];
};

const placement: Check<Extract<PresenceOperation, { kind: 'placement' }>> = (
	{ id, body, slotBoundsM, fullBodyBoundsM, fill, setbackM },
	{ solids }
) => {
	const extent = bounds(
		solids.filter((solid) => solid.body === body).flatMap(({ points }) => points)
	);
	const rule = 'presence:placement';
	if (!extent) return [failed(rule, [id, body], 'Placement has no resolved material')];
	const tolerance = defaults.geometryToleranceM;
	const vertical = /* Exact arithmetic: index of the Z axis. */ 2;
	const axes = ['X', 'Y', 'Z'];
	return fill.flatMap((ratio, axis) => {
		const min = extent.min[axis];
		const max = extent.max[axis];
		if (min < slotBoundsM.min[axis] - tolerance || max > slotBoundsM.max[axis] + tolerance)
			return [failed(rule, [id, body], `Body crosses the slot on ${axes[axis]}`)];
		const expectedAir = ratio < 1 || (axis !== vertical && setbackM > 0);
		const air = fullBodyBoundsM.max[axis] - fullBodyBoundsM.min[axis] - (max - min);
		return expectedAir && air <= tolerance
			? [failed(rule, [id, body], `Placement leaves no additional air on ${axes[axis]}`, air)]
			: [];
	});
};

/** Ordered presence check registry. A future operation adds a typed entry to this list. */
export const operationPresenceChecks = [
	{
		kind: 'placement',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'placement' ? placement(op, context) : []
	},
	{
		kind: 'shell',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'shell' ? shell(op, context) : []
	},
	{
		kind: 'sink',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'sink' ? sink(op, context) : []
	},
	{
		kind: 'pierce',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'pierce' ? pierce(op, context) : []
	},
	{
		kind: 'frame',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'frame' ? frame(op, context) : []
	},
	{
		kind: 'canopy',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'canopy' ? overhang(op, context) : []
	},
	{
		kind: 'span',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'span' ? overhang(op, context) : []
	}
] as const satisfies readonly {
	kind: PresenceOperation['kind'];
	check: Check<PresenceOperation>;
}[];

export function presenceInvariants(context: Measurements) {
	return context.input.operations.flatMap((operation) => {
		const check = operationPresenceChecks.find(({ kind }) => kind === operation.kind)?.check;
		return (
			check?.(operation, context) ?? [
				failed('presence', [operation.id], 'Operation has no registered presence check')
			]
		);
	});
}
