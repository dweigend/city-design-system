import { defaults } from '../../../config/module-connection';
import { createCatalog } from '../../core/catalog';
import { displacement, scaled, sum } from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { readLoopCenter } from '../address-space';
import { buildGangwayDeck, readGangwayClearance } from './gangway-deck';
import { hasPortOpening } from './opening';
import type { ConnectionGeometry, ConnectionType, PortPair } from './types';

function readCollarGeometry([fromPort, toPort]: PortPair): ConnectionGeometry {
	const loop = fromPort.aperture.map((point) => readPortPoint(fromPort.frame, point));
	const center = readLoopCenter(loop);
	const from = loop.map((point) =>
		sum(center, scaled(displacement(center, point), defaults.collarScaleRatio))
	);
	const shift = displacement(fromPort.frame.origin, toPort.frame.origin);
	return { from, to: from.map((point) => sum(point, shift)) };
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
	build([a, b]) {
		if (a.socket !== b.socket || a.role.across !== b.role.cell || b.role.across !== a.role.cell)
			return 'no shared face';
		return readCollarGeometry([a, b]);
	},
	clearance([a, b], forward) {
		const reverse = readCollarGeometry([b, a]);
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
