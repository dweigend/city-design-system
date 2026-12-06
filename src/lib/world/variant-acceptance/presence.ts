import { physicalPresence } from './physical-presence';
import { bodyAlignment } from '../../domain/module-body';
import { readPortPoint } from '../../core/object';
import {
	buildBodyFrame,
	readBodyFramePoint,
	readPortKey,
	readPortRef,
	worldBodyFrame
} from '../../domain/module-body';
import { defaults } from '../../../config/variant-acceptance';
import {
	bounds,
	distance,
	sum,
	isSimpleRing,
	measurePolygon,
	type Vec3
} from '../../core/geometry';
import { faceKey, failed, type Measurements } from './context';
import { insideOrOn, plane } from './measurement-geometry';
import { checkInsertIntent, checkPiercePolicy } from './insert-intent';
import { sink } from './sink-presence';
import { shell } from './shell-presence';
import { pierce } from './pierce-presence';
import type { AcceptanceFailure, PresenceOperation } from './types';

type Check<Op extends PresenceOperation> = (
	operation: Op,
	context: Measurements
) => AcceptanceFailure[];

const frame: Check<Extract<PresenceOperation, { kind: 'frame' }>> = (
	{ id, frame, source },
	{ input, faces }
) => {
	const unresolved = () => [
		failed('presence:frame', [id, frame], 'Frame or its source geometry is unresolved')
	];
	if (!source?.patches.length) return unresolved();
	const chain = [];
	const visited = new Set<string>();
	for (let key = frame; key !== worldBodyFrame.frame;) {
		const value = input.frames?.find((candidate) => candidate.frame === key);
		if (!value || visited.has(key)) return unresolved();
		visited.add(key);
		chain.unshift(value);
		key = value.parent;
	}
	let pose;
	try {
		pose = chain.reduce((parent, child) => buildBodyFrame(child, parent), worldBodyFrame);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return unresolved();
	}
	const tolerance = bodyAlignment.positionToleranceM;
	const matches = (measured: Vec3, local: Vec3) =>
		distance(measured, readBodyFramePoint(pose, local)) <= tolerance;
	const patches = source.patches;
	const authored = chain.at(-1);
	if (
		!authored ||
		(Math.abs(authored.yawRad) < defaults.frameYawRad &&
			Math.hypot(...authored.offsetM) < tolerance) ||
		!patches.some(({ inset }) => inset.some((point) => !matches(point, point)))
	)
		return [failed('presence:frame', [id, frame], 'Frame pose does not move its source geometry')];
	const failures = patches.flatMap(({ id: socket, inset }) => {
		const face = faces.get(faceKey({ body: source.id, face: socket }));
		return face?.frame === frame &&
			face.outerM.length === inset.length &&
			inset.every((point, index) => matches(face.outerM[index], point))
			? []
			: [failed('presence:frame', [id, source.id, socket], 'Face misses its transformed source')];
	});
	const ports = new Map(input.geometry.ports.map((port) => [readPortKey(readPortRef(port)), port]));
	for (const sourcePort of source.ports) {
		const port = ports.get(readPortKey(readPortRef(sourcePort)));
		const original = sourcePort.frame;
		if (
			!port ||
			!matches(port.frame.origin, original.origin) ||
			!(['u', 'v', 'normal'] as const).every((key) => {
				return matches(
					sum(port.frame.origin, port.frame[key]),
					sum(original.origin, original[key])
				);
			}) ||
			port.aperture.length !== sourcePort.aperture.length ||
			!sourcePort.aperture.every((point, i) =>
				matches(readPortPoint(port.frame, port.aperture[i]), readPortPoint(original, point))
			)
		)
			failures.push(
				failed(
					'presence:frame',
					[id, source.id, sourcePort.socket],
					'Port misses its transformed source'
				)
			);
	}
	return failures;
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
					Math.abs(face.depth(site.position)) <= bodyAlignment.positionToleranceM &&
					insideOrOn(face.project(site.position), patch, bodyAlignment.positionToleranceM)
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
		kind: 'insert-intent',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'insert-intent' ? checkInsertIntent(op, context) : []
	},
	{
		kind: 'pierce-policy',
		check: (op: PresenceOperation, context: Measurements) =>
			op.kind === 'pierce-policy' ? checkPiercePolicy(op, context) : []
	},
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
	},
	...(['hollow', 'ribbon', 'polar', 'cantilever', 'suspension'] as const).map((kind) => ({
		kind,
		check: physicalPresence
	}))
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
