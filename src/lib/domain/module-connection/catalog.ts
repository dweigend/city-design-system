import { defaults } from '../../../config/module-connection';
import { createCatalog } from '../../core/catalog';
import { displacement, dotProduct, scaled, sum, unitVector, type Vec3 } from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { directBearingGapM, hasLocalBodyFrame } from '../module-body';
import { readLoopCenter } from '../address-space';
import { buildGangwayDeck, readGangwayClearance } from './gangway-deck';
import { hasPortOpening } from './opening';
import type { ConnectionGeometry, ConnectionSite, ConnectionType, PortPair } from './types';

function readCollarGeometry(
	[fromPort, toPort]: PortPair,
	framed: boolean
): ConnectionGeometry | string {
	const loop = fromPort.aperture.map((point) => readPortPoint(fromPort.frame, point));
	const center = readLoopCenter(loop);
	const from = loop.map((point) =>
		sum(center, scaled(displacement(center, point), defaults.collarScaleRatio))
	);
	const shift = displacement(fromPort.frame.origin, toPort.frame.origin);
	if (!framed) return { from, to: from.map((point) => sum(point, shift)) };
	if (Math.hypot(...shift) === 0) return 'coincident ports';
	const up = /* Exact arithmetic: vertical projection onto a bearing face. */ [0, 0, 1] as const;
	const direction: Vec3 =
		fromPort.role.facing === 'side' ? unitVector(shift) : scaled(up, Math.sign(shift[2]));
	const outward = dotProduct(direction, fromPort.frame.normal);
	const inward = dotProduct(direction, toPort.frame.normal);
	if (outward < defaults.facingMinCosine || inward > -defaults.facingMinCosine) return 'not facing';
	const distances = from.map(
		(point) => dotProduct(displacement(point, toPort.frame.origin), toPort.frame.normal) / inward
	);
	if (distances.some((distance) => distance <= 0)) return 'collar crosses a face';
	if (fromPort.role.facing !== 'side' && distances.some((distance) => distance > directBearingGapM))
		return 'collar exceeds direct bearing gap';
	return { from, to: from.map((point, index) => sum(point, scaled(direction, distances[index]))) };
}

function usesLocalFrame(ports: PortPair, { bodies }: ConnectionSite) {
	return bodies.some(
		(body) => hasLocalBodyFrame(body) && ports.some(({ owner }) => owner === body.id)
	);
}

/** A collar joins two bodies across a shared face. On a floor or roof it carries load. */
export const collar: ConnectionType = Object.freeze<ConnectionType>({
	id: 'collar',
	role: ([a]) => (a.role.facing === 'side' ? 'passage' : 'load'),
	pairs({ bodies }) {
		const byFace = Map.groupBy(
			bodies.flatMap(({ ports }) => ports),
			({ socket }) => socket
		);
		return bodies.flatMap(({ ports }) =>
			ports.flatMap((port) => {
				const other = byFace.get(port.socket)?.find(({ owner }) => owner > port.owner);
				return other ? [[port, other] as const] : [];
			})
		);
	},
	build([a, b], site) {
		if (a.socket !== b.socket || a.role.across !== b.role.cell || b.role.across !== a.role.cell)
			return 'no shared face';
		return readCollarGeometry([a, b], usesLocalFrame([a, b], site));
	},
	clearance([a, b], forward, site) {
		const reverse = readCollarGeometry([b, a], usesLocalFrame([a, b], site));
		if (typeof reverse === 'string') return reverse;
		if (
			!hasPortOpening(a, forward.from) ||
			!hasPortOpening(a, reverse.to) ||
			!hasPortOpening(b, reverse.from) ||
			!hasPortOpening(b, forward.to)
		)
			return 'collar misses an opening';
		return undefined;
	}
});

/** A gangway provides passage between facing side ports over one shared gap. */
export const gangway: ConnectionType = Object.freeze<ConnectionType>({
	id: 'gangway',
	role: 'passage',
	pairs({ bodies }) {
		const sides = bodies.flatMap(({ ports }) =>
			ports.filter(({ role }) => role.facing === 'side' && role.across !== null)
		);
		const byGap = Map.groupBy(sides, ({ role }) => role.across);
		return [...byGap.values()].flatMap((ports) =>
			ports.flatMap((port, index) => ports.slice(index + 1).map((other) => [port, other] as const))
		);
	},
	build: buildGangwayDeck,
	clearance: readGangwayClearance
});

/** Connection types in the order a placement tries them. */
export const connectionTypes = createCatalog({ rows: [collar, gangway] });
