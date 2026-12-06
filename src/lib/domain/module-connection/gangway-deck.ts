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
import { readPortPoint } from '../../core/object';
import { hasDockClearance } from '../face-dock';
import { isAlteredBody, moduleInsetM, type ModulePort } from '../module-body';
import { hasPortOpening } from './opening';
import type { ConnectionGeometry, ConnectionSite, PortPair } from './types';

const up: Vec3 = /* Exact arithmetic: world Z basis. */ [0, 0, 1];

/** Physical aperture floor, with the original slot-based datum for legacy bodies. */
function floorZ({ site, bodies }: ConnectionSite, port: ModulePort) {
	if (bodies.some((body) => body.id === port.owner && isAlteredBody(body)))
		return Math.min(...port.aperture.map((point) => readPortPoint(port.frame, point)[2]));
	const loops = site.space.boundary(port.role.cell ?? '').flatMap(({ loop }) => loop);
	return Math.min(...loops.map(([, , z]) => z)) + moduleInsetM;
}

function deckEnd(port: ModulePort, along: Vec3, side: Vec3, lowZ: number): Vec3[] {
	const [x, y] = port.frame.origin;
	const low: Vec3 = [x, y, lowZ];
	const top = sum(low, scaled(up, defaults.gangwayDeckThicknessM));
	const opposite = scaled(side, /* Exact arithmetic: reverse the deck half-width. */ -1);
	const { origin, normal } = port.frame;
	const run = dotProduct(along, normal);
	// Intersect the longitudinal lines of the walking surface and the underside with the port.
	return [sum(top, side), sum(top, opposite), sum(low, opposite), sum(low, side)].map((point) =>
		sum(point, scaled(along, dotProduct(displacement(point, origin), normal) / run))
	);
}

/** Why two ports do not face each other over a short horizontal span, or undefined. */
function facingFault(a: ModulePort, b: ModulePort, along: Vec3) {
	const span = Math.hypot(...along);
	if (!(span > 0) || span > defaults.gangwayMaxSpanM) return 'span';
	const towards = scaled(along, 1 / span);
	const facing =
		dotProduct(towards, a.frame.normal) >= defaults.facingMinCosine &&
		dotProduct(
			scaled(towards, /* Exact arithmetic: reverse the span direction. */ -1),
			b.frame.normal
		) >= defaults.facingMinCosine;
	return facing ? undefined : 'not facing';
}

function onSameLevel({ role: a }: ModulePort, { role: b }: ModulePort, { site }: ConnectionSite) {
	return (
		a.cell !== null &&
		b.cell !== null &&
		site.space.cell(a.cell)?.level === site.space.cell(b.cell)?.level
	);
}

/** The deck of a gangway over one gap cell on the same level, or a span rejection. */
export function buildGangwayDeck([a, b]: PortPair, context: ConnectionSite) {
	if (a.role.facing !== 'side' || b.role.facing !== 'side') return 'not a side';
	const [dx, dy] = displacement(a.frame.origin, b.frame.origin);
	const along: Vec3 = [dx, dy, /* Exact arithmetic: the deck is horizontal. */ 0];
	const fault = facingFault(a, b, along);
	if (fault) return fault;
	if (!onSameLevel(a, b, context)) return 'not level';
	if (a.role.across === null || a.role.across !== b.role.across) return 'no shared empty gap';
	const side = scaled(unitVector(crossProduct(along, up)), defaults.gangwayWidthM / 2);
	const lowZ = Math.max(floorZ(context, a), floorZ(context, b));
	const from = deckEnd(a, along, side, lowZ);
	const to = deckEnd(b, along, side, lowZ);
	if (!from.every((point, i) => dotProduct(displacement(point, to[i]), along) > 0))
		return 'deck ends cross or collapse';
	return { from, to };
}

export function readGangwayClearance(
	[a, b]: PortPair,
	{ from, to }: ConnectionGeometry,
	{ site, occupancy, bodies }: ConnectionSite
) {
	const gap = a.role.across;
	const owner = gap === null ? undefined : occupancy.get(gap);
	if (gap !== null && owner !== undefined) {
		const deck = bounds([...from, ...to]);
		const body = bodies.find((body) => body.id === owner && isAlteredBody(body));
		const obstacle = bounds(
			body
				? body.patches.flatMap(({ inset }) => inset)
				: site.space.boundary(gap).flatMap(({ loop }) => loop)
		);
		if (!deck || !obstacle || !hasDockClearance(deck, [obstacle])) return 'no shared empty gap';
	}
	if (
		!hasPortOpening(a, from, defaults.apertureToleranceM) ||
		!hasPortOpening(b, to, defaults.apertureToleranceM)
	)
		return 'deck misses an opening';
	return undefined;
}
