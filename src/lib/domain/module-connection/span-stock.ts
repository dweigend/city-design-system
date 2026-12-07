import {
	bounds,
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	length,
	readLoopAreaVector,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import { fitBodySpan, readSpanEnd, readSpanLoft, spanStock, type SpanParameters } from './span';
import type { PortPair } from './types';
import type { SinkSolid } from '../module-body';

type Fit = Exclude<ReturnType<typeof fitBodySpan>, string>;
type Piece = SinkSolid['facesM'];
type StairStock = Readonly<{
	thicknessM: number;
	readTreads(points: readonly Vec3[]): readonly (readonly [Vec3, Vec3])[];
}>;
type StockParameters = Omit<SpanParameters, 'ends'>;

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
					sum(scaled(fit.side, offset * fit.walkwayWidthM), scaled(up, height))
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

function readStock(fit: Fit, ports: PortPair, mode: SpanParameters['mode'], stairs: StairStock) {
	const { contacts } = fit;
	const inset = spanStock.supportInsetRatio;
	const isStair = mode === 'stair';
	// Level landings use the same inset as the two support stations.
	const treads = isStair
		? stairs.readTreads([
				contacts[0],
				interpolation(contacts[0], [contacts[1][0], contacts[1][1], contacts[0][2]], inset),
				interpolation(contacts[1], [contacts[0][0], contacts[0][1], contacts[1][2]], inset),
				contacts[1]
			])
		: [contacts];
	const thickness = isStair
		? stairs.thicknessM
		: mode === 'tube'
			? spanStock.tubeDeckThicknessM
			: spanStock.deckThicknessM;
	const pieces = treads.map((tread, i) =>
		deckPiece(tread, fit, ports, [i === 0, i === treads.length - 1], -thickness, start)
	);
	const clearance = isStair
		? treads.map((tread, i) =>
				deckPiece(tread, fit, ports, [i === 0, i === treads.length - 1], -thickness, fit.headroomM)
			)
		: [fit.clearance];
	if (mode === 'tube') pieces.push(...tubePieces(fit, ports));
	const stations = isStair
		? [interpolation(...treads[0], half), interpolation(...treads[treads.length - 1], half)]
		: [interpolation(...contacts, inset), interpolation(...contacts, end - inset)];
	const seats = stations.map((point) => sum(point, scaled(up, -thickness)));
	return { pieces, clearance, seats };
}

/** Positive overlap of convex world-space solids, allowing face and edge contact. */
export function hasSpanOverlap(a: SinkSolid['facesM'], b: SinkSolid['facesM']) {
	const epsilon = spanStock.toleranceM;
	const points = [a.flat(), b.flat()];
	const [firstBounds, secondBounds] = points.map(bounds);
	if (
		firstBounds &&
		secondBounds &&
		firstBounds.min.some(
			(minimum, axis) =>
				minimum >= secondBounds.max[axis] || secondBounds.min[axis] >= firstBounds.max[axis]
		)
	)
		return false;
	const normals = [...a, ...b].map(readLoopAreaVector);
	const edges = (faces: SinkSolid['facesM']) =>
		faces.flatMap((face) =>
			face.map((point, i) => displacement(point, face[(i + 1) % face.length]))
		);
	const edgesB = edges(b);
	const axes = [
		...normals,
		...edges(a).flatMap((one) => edgesB.map((two) => crossProduct(one, two)))
	];
	return axes.every((axis) => {
		if (length(axis) <= epsilon ** 2) return true;
		const [first, second] = points.map((vertices) =>
			vertices.map((point) => dotProduct(point, axis))
		);
		return (
			Math.min(Math.max(...first), Math.max(...second)) -
				Math.max(Math.min(...first), Math.min(...second)) >
			epsilon * length(axis)
		);
	});
}

function clearanceFault(clearance: readonly Piece[], materials: readonly SinkSolid[]) {
	for (const { body, facesM } of materials) {
		if (!clearance.some((piece) => hasSpanOverlap(piece, facesM))) continue;
		return `Span clearance blocked by ${body}`;
	}
}

export function buildSpanStock(
	ports: PortPair,
	params: StockParameters,
	materials: readonly SinkSolid[],
	stairs: StairStock
) {
	const fitted = fitBodySpan(ports, params.mode, params.maxSpanM, params);
	if (typeof fitted === 'string') return fitted;
	if (params.mode === 'tube') {
		const inner =
			(spanStock.tubeRadiusM - spanStock.tubeWallM) * Math.cos(Math.PI / spanStock.tubeSides);
		const rise = Math.max(spanStock.tubeCenterM, fitted.headroomM - spanStock.tubeCenterM);
		if (Math.hypot(fitted.walkwayWidthM * half, rise) > inner)
			return 'Tube shell enters the clear walkway';
	}
	const { pieces, clearance, seats } = readStock(fitted, ports, params.mode, stairs);
	const blocked = clearanceFault(clearance, materials);
	if (blocked) return blocked;
	return { contacts: fitted.contacts, along: fitted.along, seats, clearance, pieces };
}
