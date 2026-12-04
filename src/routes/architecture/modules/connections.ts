import { createCatalog } from '../../../lib/core/catalog';
import { displacement, scaled, sum, type Vec3 } from '../../../lib/core/geometry';
import { readPortPoint, type ObjectPort } from '../../../lib/core/object';
import { defaults, interpretations } from '../../../config/module-study';
import { readLoopCenter } from '../../../lib/domain/address-space';
import { readGangwayDeck } from './gangway-deck';
import { indexPorts, refKey, toRef, type ModuleBody, type PortRef, type PortRole } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './study-site';

/** A connection between concrete ports, placed by the designer or suggested from contact. */
export type ConnectionSpec = Readonly<{
	id: string;
	kind: string;
	ends: readonly [PortRef, PortRef];
	source: 'placed' | 'suggested';
}>;

/** What a fitted connection does and the two loops its solid lofts between. */
export type FitResult =
	| Readonly<{
			fits: true;
			function: 'passage' | 'load';
			from: readonly Vec3[];
			to: readonly Vec3[];
	  }>
	| Readonly<{ fits: false; reason: string }>;

/** Everything a connection type reads: the site, its occupancy and the module bodies. */
export type ConnectionSite = Readonly<{
	site: Site;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
}>;

/** A registered way two ports meet (FORM-13). */
export type ConnectionType = Readonly<{
	id: string;
	suggest(site: ConnectionSite): readonly ConnectionSpec[];
	fit(spec: ConnectionSpec, site: ConnectionSite): FitResult;
}>;

type Port = ObjectPort<PortRole>;

const reject = (reason: string): FitResult => ({ fits: false, reason });

function connectionId(kind: string, ends: readonly PortRef[]) {
	return `${kind}/${ends.map(refKey).sort().join('|')}`;
}

function spec(kind: string, a: PortRef, b: PortRef, source: ConnectionSpec['source']) {
	return { id: connectionId(kind, [a, b]), kind, ends: [a, b] as const, source };
}

/** The ports at both ends, or a rejection. */
function readEnds({ ends: [a, b] }: ConnectionSpec, { bodies }: ConnectionSite) {
	const ports = indexPorts(bodies);
	const from = ports.get(refKey(a));
	const to = ports.get(refKey(b));
	if (!from || !to) return 'missing port';
	if (from.owner === to.owner) return 'one body';
	return [from, to] as const;
}

const apertureLoop = (port: Port) => port.aperture.map((point) => readPortPoint(port.frame, point));

/** A collar joins two bodies across the face they share. On a floor or roof it carries load,
 * on a side it is a passage (interpretation `collarFunction`). */
const collar: ConnectionType = {
	id: 'collar',
	suggest({ bodies }) {
		const ports = indexPorts(bodies);
		return bodies.flatMap(({ ports: own }) =>
			own.flatMap((port) => {
				const other = [...ports.values()].find(
					(next) => next.socket === port.socket && next.owner > port.owner
				);
				return other ? [spec('collar', toRef(port), toRef(other), 'suggested')] : [];
			})
		);
	},
	fit(connection, site) {
		const ends = readEnds(connection, site);
		if (typeof ends === 'string') return reject(ends);
		const [a, b] = ends;
		if (a.socket !== b.socket) return reject('no shared face');
		const loop = apertureLoop(a);
		const centre = readLoopCenter(loop);
		const from = loop.map((point) =>
			sum(centre, scaled(displacement(centre, point), defaults.collarScaleRatio))
		);
		const shift = displacement(a.frame.origin, b.frame.origin);
		const carries = interpretations.collarFunction === 'load-on-caps' && a.role.facing !== 'side';
		return {
			fits: true,
			function: carries ? 'load' : 'passage',
			from,
			to: from.map((point) => sum(point, shift))
		};
	}
};

/** A gangway decks the empty gap between two side ports that face each other on one level. */
const gangway: ConnectionType = {
	id: 'gangway',
	suggest(site) {
		const sides = site.bodies.flatMap(({ ports }) =>
			ports.filter(({ role }) => role.facing === 'side' && role.across !== null)
		);
		const byGap = Map.groupBy(sides, ({ role }) => role.across as string);
		return [...byGap.values()].flatMap((ports) =>
			ports.flatMap((a, i) =>
				ports
					.slice(i + 1)
					.filter((b) => typeof readGangwayDeck(a, b, site.site, site.occupancy) !== 'string')
					.map((b) => spec('gangway', toRef(a), toRef(b), 'suggested'))
			)
		);
	},
	fit(connection, site) {
		const ends = readEnds(connection, site);
		if (typeof ends === 'string') return reject(ends);
		const deck = readGangwayDeck(...ends, site.site, site.occupancy);
		if (typeof deck === 'string') return reject(deck);
		return { fits: true, function: 'passage', ...deck };
	}
};

/** Connection types in the order a placement tries them. */
export const connectionTypes = createCatalog<ConnectionType>({ rows: [collar, gangway] });

/** A fitted connection with its result. */
export type FittedConnection = Readonly<{
	spec: ConnectionSpec;
	fit: Extract<FitResult, { fits: true }>;
}>;

function fitted(spec: ConnectionSpec, site: ConnectionSite): FittedConnection | undefined {
	const fit = connectionTypes.get(spec.kind).fit(spec, site);
	return fit.fits ? { spec, fit } : undefined;
}

/** The first connection type in catalog order that fits two ports, or undefined. */
export function placeConnection(
	site: ConnectionSite,
	a: PortRef,
	b: PortRef
): ConnectionSpec | undefined {
	for (const type of connectionTypes.rows) {
		const candidate = spec(type.id, a, b, 'placed');
		if (type.fit(candidate, site).fits) return candidate;
	}
	return undefined;
}

const endsKey = ({ ends }: ConnectionSpec) => ends.map(refKey).sort().join('|');

/** Placed connections that still fit, then suggestions on other port pairs when switched on. */
export function readConnections(
	site: ConnectionSite,
	placed: readonly ConnectionSpec[],
	suggestions: boolean
): readonly FittedConnection[] {
	const kept = placed.flatMap((entry) => fitted(entry, site) ?? []);
	if (!suggestions) return kept;
	const taken = new Set(kept.map(({ spec }) => endsKey(spec)));
	const suggested = connectionTypes.rows
		.flatMap((type) => type.suggest(site))
		.filter((entry) => !taken.has(endsKey(entry)) && taken.add(endsKey(entry)))
		.flatMap((entry) => fitted(entry, site) ?? []);
	return [...kept, ...suggested];
}
