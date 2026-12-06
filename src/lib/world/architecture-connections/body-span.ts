import {
	displacement,
	dotProduct,
	interpolation,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import { accessDeckThicknessM, readStairTreads } from '../../domain/movement-network';
import {
	readConnectionKey,
	fitBodySpan,
	readSpanEnd,
	readSpanLoft,
	hasSpanOverlap,
	spanStock,
	type PortPair,
	type SpanParameters
} from '../../domain/module-connection';
import { readPortRef, type SinkSolid } from '../../domain/module-body';

type Fit = Exclude<ReturnType<typeof fitBodySpan>, string>;
type Piece = SinkSolid['facesM'];
const up: Vec3 = /* Exact arithmetic: the Z axis. */ [0, 0, 1];
const half = /* Exact arithmetic: half width. */ 0.5;
const start = /* Exact arithmetic: first endpoint index and zero height offset. */ 0;
const end = /* Exact arithmetic: normalized endpoint parameter. */ 1;

function deckPiece(
	[a, b]: readonly [Vec3, Vec3],
	fit: Fit,
	ports: PortPair,
	caps: readonly [boolean, boolean],
	bottom: number,
	top: number
) {
	const ring = (point: Vec3, index: 0 | 1) =>
		[bottom, top].flatMap((height, edge) =>
			(edge ? [half, -half] : [-half, half]).map((offset) => {
				const vertex = sum(
					point,
					sum(scaled(fit.side, offset * spanStock.widthM), scaled(up, height))
				);
				return caps[index] ? readSpanEnd(vertex, fit.along, ports[index]) : vertex;
			})
		);
	return readSpanLoft(ring(a, start), ring(b, end));
}

function tubePieces(fit: Fit, ports: PortPair) {
	const axis = fit.contacts.map((point) => sum(point, scaled(up, spanStock.tubeCenterM)));
	const sides = spanStock.tubeSides;
	const stride = /* Exact arithmetic: vertex width in XYZ coordinates. */ 3;
	function rings(radius: number) {
		const { body } = createSweptTube(axis, {
			radius,
			radialSegments: sides,
			startTransverse: fit.side,
			endTransverse: fit.side
		});
		return ports.map((port, cap) =>
			Array.from({ length: sides }, (_, i) => {
				const index = (sides * cap + i) * stride;
				const vertex: Vec3 = [
					body.positions[index],
					body.positions[index + 1],
					body.positions[index + 2]
				];
				return readSpanEnd(vertex, fit.along, port);
			})
		);
	}
	const outer = rings(spanStock.tubeRadiusM);
	const inner = rings(spanStock.tubeRadiusM - spanStock.tubeWallM);
	return outer[0].map((_, i) => {
		const n = (i + 1) % sides;
		const section = (cap: number) => [outer[cap][i], outer[cap][n], inner[cap][n], inner[cap][i]];
		return readSpanLoft(section(start), section(end));
	});
}

function readStock(fit: Fit, ports: PortPair, mode: SpanParameters['mode']) {
	const { contacts } = fit;
	const inset = spanStock.supportInsetRatio;
	const isStair = mode === 'stair';
	// Level landings use the same inset as the two support stations.
	const treads = isStair
		? readStairTreads([
				contacts[0],
				interpolation(contacts[0], [contacts[1][0], contacts[1][1], contacts[0][2]], inset),
				interpolation(contacts[1], [contacts[0][0], contacts[0][1], contacts[1][2]], inset),
				contacts[1]
			])
		: [contacts];
	const thickness = isStair
		? accessDeckThicknessM
		: mode === 'tube'
			? spanStock.tubeDeckThicknessM
			: spanStock.deckThicknessM;
	const pieces = treads.map((tread, i) =>
		deckPiece(tread, fit, ports, [i === 0, i === treads.length - 1], -thickness, start)
	);
	const clearance = isStair
		? treads.map((tread, i) =>
				deckPiece(
					tread,
					fit,
					ports,
					[i === 0, i === treads.length - 1],
					-thickness,
					spanStock.headroomM
				)
			)
		: [fit.clearance];
	if (mode === 'tube') pieces.push(...tubePieces(fit, ports));
	const stations = isStair
		? [interpolation(...treads[0], half), interpolation(...treads[treads.length - 1], half)]
		: [interpolation(...contacts, inset), interpolation(...contacts, end - inset)];
	const seats = stations.map((point) => sum(point, scaled(up, -thickness)));
	return { pieces, clearance, seats };
}

function clearanceFault(clearance: readonly Piece[], materials: readonly SinkSolid[]) {
	for (const { body, facesM } of materials) {
		if (!clearance.some((piece) => hasSpanOverlap(piece, facesM))) continue;
		return `Span clearance blocked by ${body}`;
	}
}

/** Stable ID of the span across its two addressed endpoints. */
export function readSpanId(ends: SpanParameters['ends']) {
	return `span/${readConnectionKey(ends)}`;
}

/** Fits and resolves stock into measured convex pieces, or returns the first fit rejection. */
export function buildBodySpan(
	ports: PortPair,
	params: SpanParameters,
	materials: readonly SinkSolid[]
) {
	const fitted = fitBodySpan(ports, params.mode, params.maxSpanM);
	if (typeof fitted === 'string') return fitted;
	if (params.mode === 'tube') {
		const inner =
			(spanStock.tubeRadiusM - spanStock.tubeWallM) * Math.cos(Math.PI / spanStock.tubeSides);
		const rise = Math.max(spanStock.tubeCenterM, spanStock.headroomM - spanStock.tubeCenterM);
		if (Math.hypot(spanStock.widthM * half, rise) > inner)
			return 'Tube shell enters the clear walkway';
	}
	const { pieces, clearance, seats } = readStock(fitted, ports, params.mode);
	const blocked = clearanceFault(clearance, materials);
	if (blocked) return blocked;
	const id = readSpanId(params.ends);
	return {
		id,
		contacts: fitted.contacts,
		along: fitted.along,
		seats,
		material: pieces.map((facesM) => ({ body: id, facesM }))
	};
}

/** Searches facing pairs in stable port order, choosing the shortest clear, fitting span. */
export function readSpanCandidate(
	ports: readonly PortPair[number][],
	mode: SpanParameters['mode'],
	materials: readonly SinkSolid[],
	maxSpanM?: number
) {
	const candidates = ports.flatMap((first, i) =>
		ports.slice(i + 1).flatMap((second) => {
			const pair = [first, second] as const;
			const fit = fitBodySpan(pair, mode, maxSpanM);
			return typeof fit === 'string' ? [] : [{ pair, run: fit.run }];
		})
	);
	const ordered = candidates.sort((a, b) => a.run - b.run);
	for (const {
		pair: [a, b]
	} of ordered) {
		const params = { mode, ends: [readPortRef(a), readPortRef(b)], maxSpanM } as const;
		if (typeof buildBodySpan([a, b], params, materials) !== 'string') return params;
	}
}

/** True for convex, outward-faced body material supported by the clearance solver. */
export function validateSpanSolid({ facesM }: SinkSolid) {
	const points = facesM.flat();
	return facesM.every((face) => {
		const normal = unitVector(readLoopAreaVector(face));
		return points.every(
			(point) => dotProduct(displacement(face[0], point), normal) <= spanStock.toleranceM
		);
	});
}
