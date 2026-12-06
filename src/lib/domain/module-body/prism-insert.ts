import { faceBasis, posePrismGuest } from './prism-pose';
import { defaults } from '../../../config/module-body';
import {
	convexHull,
	displacement,
	dotProduct,
	measureOffsetDot,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { type BodyPatch, type ModuleBody } from './body';
import type { BodyFaceRef, BodyInsertParameters } from './body-model';
import { buildPrismCut, readPrismEnvelope } from './prism-cut';
import { readExposedPrismGuest } from './prism-ports';
import { cutGridM, quantizeCut } from './prism-material';

type Host = Readonly<{ body: ModuleBody; face: BodyFaceRef; exit?: string }>;
function readFace({ body, face }: Host) {
	const patch = body.patches.find(
		({ id, physical }) => id === face.face || physical?.source === face.face
	);
	if (!patch) throw new RangeError(`Unknown prism entry face ${face.face}`);
	return patch;
}

function sectionAt(entry: BodyPatch, axis: Vec3, leading: readonly Vec3[], clearance: number) {
	const frame = faceBasis(entry, /* Exact arithmetic: exterior face keeps its normal. */ 1);
	const rate = dotProduct(entry.normal, axis);
	if (quantizeCut(rate) >= 0) throw new RangeError('Prism guest does not enter a named host face');
	const toPlane = (point: Vec3) =>
		sum(point, scaled(axis, measureOffsetDot(entry.normal, point, frame.origin) / rate));
	const section = convexHull(
		leading.map((point): Vec2 => {
			const vector = displacement(frame.origin, toPlane(point));
			return [dotProduct(frame.u, vector), dotProduct(frame.v, vector)];
		})
	);
	const outward = section.map(([x, y], i) => {
		const [u, v] = section[(i + 1) % section.length];
		return unitVector([v - y, x - u, /* Exact arithmetic: UV vector has no normal component. */ 0]);
	});
	return section.map(([x, y], i) => {
		const n = outward[i];
		const previous = outward[(i + section.length - 1) % section.length];
		const offset = scaled(
			sum(n, previous),
			clearance /
				/* Exact arithmetic: dot product of a unit normal with itself. */ (1 +
					dotProduct(n, previous))
		);
		return sum(frame.origin, sum(scaled(frame.u, x + offset[0]), scaled(frame.v, y + offset[1])));
	});
}

function cutHost(
	target: Host,
	guest: ReturnType<typeof posePrismGuest>,
	ends: Readonly<{ leading: readonly Vec3[]; trailing: readonly Vec3[] }>,
	params: BodyInsertParameters,
	operation: string
) {
	const entry = readFace(target);
	const { leading, trailing } = ends;
	const offset = (point: Vec3) => measureOffsetDot(entry.normal, entry.inset[0], point);
	const rate = dotProduct(entry.normal, guest.axis);
	if (
		quantizeCut(rate) >= 0 ||
		leading.some((point) => quantizeCut(offset(point)) >= 0) ||
		trailing.some((point) => quantizeCut(offset(point)) <= 0)
	)
		throw new RangeError(`Finite prism guest does not cross entry of host ${target.body.id}`);
	const rimM = sectionAt(entry, guest.axis, leading, params.clearanceM);
	const spec = { face: entry.id, rimM, direction: guest.axis, marginM: defaults.sinkMinimumWebM };
	if (params.mode === 'sink') {
		const cap = { origin: leading[0], normal: guest.axis };
		return buildPrismCut(target.body, { ...spec, mode: 'sink', cap }, operation);
	}
	if (!target.exit) throw new RangeError('Prism piercing requires an addressed exit face');
	const exit = target.body.patches.find(
		({ id, physical }) => id === target.exit || physical?.source === target.exit
	);
	if (
		!exit ||
		leading.some((point) => quantizeCut(measureOffsetDot(exit.normal, exit.inset[0], point)) <= 0)
	)
		throw new RangeError('Prism guest fails to extend through its exit');
	return buildPrismCut(target.body, { ...spec, mode: 'pierce', exit: target.exit }, operation);
}

function readPrismEnds(guest: ModuleBody, socket?: string) {
	const face =
		guest.patches.find(({ id }) => id === (socket ?? 'top')) ??
		(socket === undefined ? guest.patches.find(({ normal }) => normal[2] === 1) : undefined);
	if (!face) throw new RangeError('Prism insertion needs a named leading cap');
	const depth = Math.max(
		...guest.patches.flatMap(({ inset }) =>
			inset.map((point) => measureOffsetDot(face.normal, point, face.inset[0]))
		)
	);
	const back = guest.patches.find(
		({ normal, inset }) =>
			quantizeCut(dotProduct(normal, face.normal) + 1) === 0 &&
			inset.every(
				(point) => quantizeCut(measureOffsetDot(face.normal, point, face.inset[0]) - depth) === 0
			)
	);
	if (
		!back ||
		face.inset.length !== back.inset.length ||
		!face.inset.every((point) =>
			back.inset.some(
				(p) =>
					quantizeCut(Math.hypot(...displacement(p, sum(point, scaled(face.normal, -depth))))) === 0
			)
		)
	)
		throw new RangeError('Prism cap needs a congruent opposite cap');
	return { face, depth };
}

function validateInsertion(
	guest: ModuleBody,
	hosts: readonly Host[],
	params: BodyInsertParameters
) {
	if (
		!hosts.length ||
		guest.inserted ||
		guest.carved ||
		new Set(hosts.map(({ body }) => body.id)).size !== hosts.length ||
		hosts.some(({ body, face }) => body.id === guest.id || face.body !== body.id)
	)
		throw new RangeError('Prism insertion requires distinct hosts and a fresh guest');
	if (
		!Number.isFinite(params.depthM) ||
		params.depthM <= cutGridM ||
		!Number.isFinite(params.clearanceM) ||
		params.clearanceM < 0
	)
		throw new RangeError('Prism insertion requires positive depth and nonnegative clearance');
}

export function buildPrismInsertion(
	guest: ModuleBody,
	hosts: readonly Host[],
	params: BodyInsertParameters,
	operation: string
) {
	if (params.mode !== 'sink' && params.mode !== 'pierce')
		throw new RangeError('Prism insertion must be a sink or a pierce');
	validateInsertion(guest, hosts, params);
	const { face, depth } = readPrismEnds(guest, params.prism?.guestFace);
	if (params.depthM >= depth - cutGridM)
		throw new RangeError('Prism guest must extend outside the entry face');
	const posed = posePrismGuest(guest, face, readFace(hosts[0]), params.depthM);
	const leading = posed.body.patches.find(({ id }) => id === face.id)?.inset ?? [];
	const trailing = leading.map((point) => sum(point, scaled(posed.axis, -depth)));
	const cuts = hosts.map((target) =>
		cutHost(target, posed, { leading, trailing }, params, operation)
	);
	const { body: inserted, cutPorts } =
		params.mode === 'sink'
			? readExposedPrismGuest(
					posed.body,
					cuts.flatMap(({ body }) => body.physical?.pieces ?? []),
					operation
				)
			: { body: posed.body, cutPorts: [] };
	return {
		guest: { ...inserted, insertHosts: hosts.map(({ body }) => body.id) },
		cuts,
		cutPorts,
		entryFaces: hosts.map((target) => ({ face: target.face, outerM: readFace(target).inset })),
		envelopes: hosts.map(({ body }) => ({ body: body.id, facesM: readPrismEnvelope(body) }))
	};
}
