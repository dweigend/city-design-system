import { spanWallBearingMaxRunM } from '../../../config/architecture-growth';
import {
	crossProduct,
	displacement,
	dotProduct,
	length as measureLength,
	measurePolygon,
	scaled,
	sum,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createObjectPort } from '../../core/object';
import { readLoopCenter } from '../../domain/address-space';
import type { ModulePort, SinkSolid } from '../../domain/module-body';
import {
	hasSpanPortFit,
	readSpanEnd,
	readSpanLoft,
	spanStock,
	type PortPair,
	type SpanParameters
} from '../../domain/module-connection';
import type { buildBodySpan } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import { boundSolid, solidsOverlap } from './solid-clearance';
import { createSpanSeat, resolveSpanSupport, type ResolvedSpanSupport } from './span-supports';

const up: Vec3 = /* Exact arithmetic: world vertical basis. */ [0, 0, 1];
const down: Vec3 = /* Exact arithmetic: underside normal. */ [0, 0, -1];
const halfWidth = spanStock.supportWidthM / /* Exact arithmetic: half width. */ 2;

const reverse = /* Exact arithmetic: reverses a vector direction. */ -1;
const firstEnd = /* Exact arithmetic: first of two span endpoints. */ 0;
const secondEnd = /* Exact arithmetic: second of two span endpoints. */ 1;

function portOnPatch(template: ModulePort, socket: string, patch: readonly Vec3[]): ModulePort {
	const origin = readLoopCenter(patch);
	const { u, v } = template.frame;
	const aperture = patch.map((point): Vec2 => {
		const delta = displacement(origin, point);
		return [dotProduct(delta, u), dotProduct(delta, v)];
	});
	return createObjectPort({
		...template,
		socket,
		frame: { ...template.frame, origin },
		aperture: measurePolygon(aperture).area < 0 ? aperture.toReversed() : aperture
	});
}

/** Fits a short deck end on a bracket attached to its own landing wall. */
function resolveSpanWallSupport(
	id: string,
	owner: string,
	host: ModulePort,
	contact: Vec3,
	intoSpan: Vec3,
	materials: readonly SinkSolid[]
): ResolvedSpanSupport | undefined {
	const underside = sum(contact, scaled(down, spanStock.deckThicknessM));
	const side = scaled(crossProduct(up, intoSpan), halfWidth);
	const a = readSpanEnd(sum(underside, scaled(side, reverse)), intoSpan, host);
	const b = readSpanEnd(sum(underside, side), intoSpan, host);
	// Brace below the threshold so the end seat leaves a clear wall strip around the door.
	const depth = scaled(intoSpan, spanStock.supportWidthM);
	const drop = scaled(down, spanStock.supportWidthM);
	const section = (edge: Vec3) => {
		const wallTop = sum(edge, drop);
		const wallBottom = sum(wallTop, drop);
		const seatStart = sum(edge, depth);
		const seatEnd = sum(seatStart, depth);
		return {
			wallTop,
			wallBottom,
			seatStart,
			seatEnd,
			ring: [wallTop, seatStart, seatEnd, wallBottom]
		};
	};
	const start = section(a);
	const end = section(b);
	const wallPatch = [end.wallTop, start.wallTop, start.wallBottom, end.wallBottom];
	if (!hasSpanPortFit(host, wallPatch)) return;
	const patchM = [end.seatStart, end.seatEnd, start.seatEnd, start.seatStart];
	const facesM = readSpanLoft(start.ring, end.ring);
	const solid = boundSolid(facesM);
	if (materials.some(({ facesM }) => solidsOverlap(solid, boundSolid(facesM)))) return;

	const seat = portOnPatch(createSpanSeat(owner, id, host.role.cell, underside), id, patchM);
	const bearing = portOnPatch(host, `${id}/wall`, wallPatch);
	return {
		id,
		seat,
		bearing,
		patchM,
		contacts: [seat.frame.origin, bearing.frame.origin],
		ground: false,
		wall: true,
		material: { body: id, facesM }
	};
}

type StockSpan = Exclude<ReturnType<typeof buildBodySpan>, string>;

/** Fits wall bearings for a short deck, or founds the standard support columns. */
export function readSpanSeats(
	span: StockSpan,
	pair: PortPair,
	mode: SpanParameters['mode'],
	site: StructureSite,
	occupied: readonly SinkSolid[]
): ResolvedSpanSupport[] | string {
	const materials = [...occupied, ...span.material];
	const supportId = (i: number) => `${span.id}/support/${i}`;
	if (mode === 'deck' && measureLength(displacement(...span.contacts)) <= spanWallBearingMaxRunM) {
		const first = resolveSpanWallSupport(
			supportId(firstEnd),
			span.id,
			pair[0],
			span.contacts[0],
			span.along,
			materials
		);
		const second =
			first &&
			resolveSpanWallSupport(
				supportId(secondEnd),
				span.id,
				pair[1],
				span.contacts[1],
				scaled(span.along, reverse),
				[...materials, first.material]
			);
		if (first && second) return [first, second];
	}
	const supports: ResolvedSpanSupport[] = [];
	for (const [i, seat] of span.seats.entries()) {
		const id = supportId(i);
		const support = resolveSpanSupport(
			id,
			createSpanSeat(span.id, id, pair[0].role.cell, seat),
			site,
			[...materials, ...supports.map(({ material }) => material)]
		);
		if (typeof support === 'string') return support;
		supports.push(support);
	}
	return supports;
}
