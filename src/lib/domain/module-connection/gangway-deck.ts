import { defaults } from '../../../config/module-connection';
import {
	bounds,
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { hasDockAperture, hasDockClearance } from '../face-dock';
import { moduleInsetM, type ModulePort } from '../module-body';
import type { ConnectionGeometry, ConnectionSite, PortPair } from './types';

const up: Vec3 = /* Exact arithmetic: world Z basis. */ [0, 0, 1];

/** Deck height meets the inset floor of the cell at the start of the span. */
function deckZ({ site }: ConnectionSite, port: ModulePort) {
	const loops = site.space.boundary(port.role.cell).flatMap(({ loop }) => loop);
	return Math.min(...loops.map(([, , z]) => z)) + moduleInsetM;
}

function deckEnd(port: ModulePort, side: Vec3, z: number): Vec3[] {
	const [x, y] = port.frame.origin;
	const top: Vec3 = [x, y, z];
	const low = sum(top, scaled(up, -defaults.gangwayDeckThicknessM));
	const opposite = scaled(side, /* Exact arithmetic: reverse the deck half-width. */ -1);
	return [sum(top, side), sum(top, opposite), sum(low, opposite), sum(low, side)];
}

/** Why two ports do not face each other over a short horizontal span, or undefined. */
function facingFault(a: ModulePort, b: ModulePort) {
	const [dx, dy] = displacement(a.frame.origin, b.frame.origin);
	const span = Math.hypot(dx, dy);
	if (!(span > 0) || span > defaults.gangwayMaxSpanM) return 'span';
	const towards: Vec3 = [dx / span, dy / span, /* Exact arithmetic: horizontal direction. */ 0];
	const facing =
		dotProduct(towards, a.frame.normal) >= defaults.facingMinCosine &&
		dotProduct(
			scaled(towards, /* Exact arithmetic: reverse the span direction. */ -1),
			b.frame.normal
		) >= defaults.facingMinCosine;
	return facing ? undefined : 'not facing';
}

/** The deck of a gangway over one gap cell on the same level, or a span rejection. */
export function buildGangwayDeck([a, b]: PortPair, context: ConnectionSite) {
	if (a.role.facing !== 'side' || b.role.facing !== 'side') return 'not a side';
	const fault = facingFault(a, b);
	if (fault) return fault;
	const { space } = context.site;
	if (space.cell(a.role.cell)?.level !== space.cell(b.role.cell)?.level) return 'not level';
	if (a.role.across === null || a.role.across !== b.role.across) return 'no shared empty gap';
	const along = displacement(a.frame.origin, b.frame.origin);
	const side = scaled(unitVector(crossProduct(along, up)), defaults.gangwayWidthM / 2);
	const z = deckZ(context, a);
	return { from: deckEnd(a, side, z), to: deckEnd(b, side, z) };
}

function meetsOpening(port: ModulePort, end: readonly Vec3[]) {
	// Exact geometry: the first two vertices are the top edge of the deck.
	return end.slice(0, 2).every((point) => {
		const local = displacement(port.frame.origin, point);
		return hasDockAperture(
			port.aperture,
			[dotProduct(local, port.frame.u), dotProduct(local, port.frame.v)],
			defaults.apertureToleranceM
		);
	});
}

export function readGangwayClearance(
	[a, b]: PortPair,
	{ from, to }: ConnectionGeometry,
	{ site, occupancy }: ConnectionSite
) {
	const gap = a.role.across;
	if (gap !== null && occupancy.has(gap)) {
		const deck = bounds([...from, ...to]);
		const reserved = bounds(site.space.boundary(gap).flatMap(({ loop }) => loop));
		if (!deck || !reserved || !hasDockClearance(deck, [reserved])) return 'no shared empty gap';
	}
	if (!meetsOpening(a, from) || !meetsOpening(b, to)) return 'deck misses an opening';
	return undefined;
}
