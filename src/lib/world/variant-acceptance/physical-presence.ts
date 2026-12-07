import { measureBodyOverhang } from '../../domain/module-body';
import { clipToOutline } from '../../domain/material';
import { distance, measureOffsetDot, measurePolygon, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { defaults } from '../../../config/variant-acceptance';
import { faceKey, failed, type Measurements } from './context';
import { plane, ringGap, section } from './measurement-geometry';
import type { PresenceOperation } from './types';

type PhysicalPresence = Extract<
	PresenceOperation,
	{ kind: 'hollow' | 'ribbon' | 'polar' | 'cantilever' | 'suspension' }
>;
const tolerance = defaults.geometryToleranceM;

function founded(body: string, context: Measurements) {
	const joints = context.input.bear.bodyJoints[body];
	return Boolean(joints?.length && joints.every(context.isFounded));
}

function sameRing(a: readonly Vec3[], b: readonly Vec3[]) {
	return (
		a.length === b.length &&
		a.every((point) => b.some((other) => distance(point, other) <= tolerance))
	);
}

function rimIsClear(
	body: string,
	rim: readonly Vec3[],
	frame: ReturnType<typeof plane>,
	{ solids }: Measurements
) {
	const outline = rim.map(frame.project);
	return solids
		.filter((solid) => solid.body === body)
		.every(
			(solid) =>
				Math.abs(measurePolygon(clipToOutline(section(solid, frame), outline)).area) <=
				tolerance * tolerance
		);
}

function hollow(op: Extract<PhysicalPresence, { kind: 'hollow' }>, context: Measurements) {
	const { id, body, use, marginM } = op;
	const openings = context.openings.filter(({ host, group }) => host.body === body && group === id);
	const found =
		openings.length === op.ends &&
		openings.every(({ kind, id, rimM, hostBoundary, plane }) => {
			const port = context.input.geometry.ports.find(
				({ owner, socket }) => owner === body && socket === id
			);
			const boundary = context.bodyFaces
				.get(body)
				?.some(({ holesM }) => holesM.some((hole) => sameRing(hole, rimM)));
			if (kind !== use || !port || !boundary || !hostBoundary || !plane) return false;
			const gap = ringGap(hostBoundary.map(plane.project), rimM.map(plane.project));
			return gap >= marginM - tolerance && rimIsClear(body, rimM, plane, context);
		});
	return found && founded(body, context)
		? []
		: [
				failed(
					'presence:hollow',
					[id, body],
					'Hollow needs addressable rims, intact margins, open ports and a founded host'
				)
			];
}

function fold(
	{ body, uses, thicknessM }: Extract<PhysicalPresence, { kind: 'ribbon' }>,
	context: Measurements
) {
	const firstSkin = /* Exact arithmetic: first skin after the two end caps. */ '2';
	const secondSkin = /* Exact arithmetic: opposite skin after the first joint face. */ '4';
	const sides = uses.map((use, i) => {
		const face = (role: string, part: string) =>
			context.faces.get(faceKey({ body, face: encodeKey(['ribbon', String(i), role, part]) }))
				?.outerM;
		return { top: face(use, firstSkin), bottom: face('edge', secondSkin) };
	});
	const joined = (a: readonly Vec3[], b?: readonly Vec3[]) =>
		b?.length &&
		a.filter((point) => b.some((other) => distance(point, other) <= tolerance)).length >=
			/* Exact arithmetic: a shared edge has two vertices. */ 2;
	return (
		sides.length &&
		sides.every(({ top, bottom }, index) => {
			const frame = top && plane(top);
			if (!frame || !top || !bottom) return false;
			const valid = bottom.every(
				(point) =>
					Math.abs(Math.abs(measureOffsetDot(frame.normal, top[0], point)) - thicknessM) <=
					tolerance
			);
			const next = sides[index + 1];
			return valid && (!next || (joined(top, next.top) && joined(bottom, next.bottom)));
		})
	);
}

function polar(op: Extract<PhysicalPresence, { kind: 'polar' }>, context: Measurements) {
	const { geometry } = context.input;
	const poses = op.frames.map(({ frame }) =>
		geometry.polarFrames?.find((pose) => pose.frame === frame)
	);
	const matches =
		op.frames.length > 0 &&
		op.frames.every(({ frame, originM, yawRad }, i) => {
			const pose = poses[i];
			return (
				pose &&
				distance(pose.originM, originM) <= tolerance &&
				Math.abs(pose.yawRad - yawRad) <= tolerance &&
				geometry.faces.some((face) => face.frame === frame)
			);
		});
	return matches
		? []
		: [failed('presence:polar', [op.id], 'Polar or twisted placement misses its measured frames')];
}

function cantileverRatio(
	support: NonNullable<Measurements['input']['geometry']['physicalBearings']>[number],
	limit: number,
	{ bodyFaces }: Measurements
) {
	const points = (body: string) => bodyFaces.get(body)?.flatMap(({ outerM }) => outerM) ?? [];
	const measured = measureBodyOverhang(
		points(support.seat.module),
		points(support.bearing.module),
		support.contacts[1]
	);
	return (
		support.mode === 'moment' &&
		measured !== undefined &&
		measured.ratio > 0 &&
		measured.ratio <= limit
	);
}

function bearing(
	op: Extract<PhysicalPresence, { kind: 'cantilever' | 'suspension' }>,
	context: Measurements
) {
	const support = context.input.geometry.physicalBearings?.find(({ id }) => id === op.bearing);
	if (!support || support.seat.module !== op.body || !founded(op.body, context))
		return [
			failed(`presence:${op.kind}`, [op.id, op.body], 'Body has no founded named bearing path')
		];
	const valid =
		op.kind === 'cantilever'
			? cantileverRatio(support, op.maxRatio, context)
			: support.mode === 'tie' && support.contacts[1][2] > support.contacts[0][2] + tolerance;
	return valid
		? []
		: [
				failed(
					`presence:${op.kind}`,
					[op.id, support.id],
					'Bearing direction or cantilever ratio misses the intended load path'
				)
			];
}

export function physicalPresence(op: PresenceOperation, context: Measurements) {
	switch (op.kind) {
		case 'hollow':
			return hollow(op, context);
		case 'ribbon':
			return fold(op, context) && founded(op.body, context)
				? []
				: [
						failed(
							'presence:ribbon',
							[op.id, op.body],
							'Ribbon needs shared folds, matching thickness and a founded load path'
						)
					];
		case 'polar':
			return polar(op, context);
		case 'cantilever':
		case 'suspension':
			return bearing(op, context);
		default:
			return [];
	}
}
