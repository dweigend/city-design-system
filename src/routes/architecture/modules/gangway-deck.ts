import {
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../../lib/core/geometry';
import type { ObjectPort } from '../../../lib/core/object';
import { defaults } from '../../../config/module-study';
import type { PortRole } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './study-site';

type Port = ObjectPort<PortRole>;

/** Deck height at a port: the floor of its cell plus the body inset, where a body standing on
 * that storey begins. */
function deckZ(site: Site, port: Port) {
	const loops = site.space.boundary(port.role.cell).flatMap(({ loop }) => loop);
	return Math.min(...loops.map(([, , z]) => z)) + defaults.moduleInsetM;
}

function deckEnd(port: Port, side: Vec3, z: number): Vec3[] {
	const [x, y] = port.frame.origin;
	const top: Vec3 = [x, y, z];
	const low = sum(top, [0, 0, -defaults.gangwayDeckThicknessM]);
	return [sum(top, side), sum(top, scaled(side, -1)), sum(low, scaled(side, -1)), sum(low, side)];
}

/** Why two ports do not face each other over a short horizontal span, or undefined. */
function facingFault(a: Port, b: Port) {
	const [dx, dy] = displacement(a.frame.origin, b.frame.origin);
	const span = Math.hypot(dx, dy);
	if (!(span > 0) || span > defaults.gangwayMaxSpanM) return 'span';
	const towards: Vec3 = [dx / span, dy / span, 0];
	const facing =
		dotProduct(towards, a.frame.normal) >= defaults.facingMinCosine &&
		dotProduct(scaled(towards, -1), b.frame.normal) >= defaults.facingMinCosine;
	return facing ? undefined : 'not facing';
}

/** Whether a point on a port's plane lies inside its opening, up to `levelToleranceM`. */
function insideOpening(port: Port, point: Vec3) {
	const local = displacement(port.frame.origin, point);
	const [u, v] = [dotProduct(local, port.frame.u), dotProduct(local, port.frame.v)];
	const ring = port.aperture;
	return ring.every(([ax, ay], i) => {
		const [bx, by] = ring[(i + 1) % ring.length];
		const cross = (bx - ax) * (v - ay) - (by - ay) * (u - ax);
		return cross >= -defaults.levelToleranceM * Math.hypot(bx - ax, by - ay);
	});
}

/** Why two ports do not open onto one shared, empty gap cell on the same storey. */
function readGapFault(a: Port, b: Port, site: Site, occupancy: Occupancy) {
	if (site.space.cell(a.role.cell)?.level !== site.space.cell(b.role.cell)?.level)
		return 'not level';
	const gap = a.role.across;
	if (gap === null || gap !== b.role.across || occupancy.has(gap)) return 'no shared empty gap';
	return undefined;
}

/** The deck of a gangway between two side ports, or why it does not fit: the ports face each
 * other on one storey across one shared, empty gap cell, and the deck top meets both openings.
 * Suggestion and placement read the same rule. */
export function readGangwayDeck(a: Port, b: Port, site: Site, occupancy: Occupancy) {
	if (a.role.facing !== 'side' || b.role.facing !== 'side') return 'not a side';
	if (a.owner === b.owner) return 'one body';
	const fault = facingFault(a, b);
	if (fault) return fault;
	const gapFault = readGapFault(a, b, site, occupancy);
	if (gapFault) return gapFault;
	const along = displacement(a.frame.origin, b.frame.origin);
	const side = scaled(unitVector(crossProduct(along, [0, 0, 1])), defaults.gangwayWidthM / 2);
	const z = deckZ(site, a);
	const from = deckEnd(a, side, z);
	const to = deckEnd(b, side, z);
	const meets = (port: Port, end: readonly Vec3[]) =>
		end.slice(0, 2).every((point) => insideOpening(port, point));
	if (!meets(a, from) || !meets(b, to)) return 'deck misses an opening';
	return { from, to };
}
