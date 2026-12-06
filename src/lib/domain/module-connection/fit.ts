import { readPortIndex, readPortKey, readPortRef, type PortRef } from '../module-body';
import { connectionTypes } from './catalog';
import type {
	ConnectionKind,
	ConnectionSite,
	ConnectionSpec,
	ConnectionType,
	FitResult,
	PortPair
} from './types';

const reject = (reason: string): FitResult => ({ fits: false, reason });

/** An order-independent key for two concrete port addresses. */
export function readConnectionKey(ends: readonly [PortRef, PortRef]) {
	return ends.map(readPortKey).sort().join('|');
}

function createSpec(
	kind: ConnectionKind,
	ends: readonly [PortRef, PortRef],
	source: ConnectionSpec['source']
): ConnectionSpec {
	return { id: `${kind}/${readConnectionKey(ends)}`, kind, ends, source };
}

function fitPair(type: ConnectionType, ports: PortPair, site: ConnectionSite): FitResult {
	if (
		ports.some(({ owner, role }) => role.cell === null || site.occupancy.get(role.cell) !== owner)
	)
		return reject('missing port');
	if (ports[0].owner === ports[1].owner) return reject('one body');
	const geometry = type.build(ports, site);
	if (typeof geometry === 'string') return reject(geometry);
	const fault = type.clearance?.(ports, geometry, site);
	if (fault) return reject(fault);
	const role = typeof type.role === 'function' ? type.role(ports) : type.role;
	return { fits: true, role, ...geometry };
}

/** Binds one spec to the current ports and fits it with the registered type. */
export function fitConnection(spec: ConnectionSpec, site: ConnectionSite): FitResult {
	return createConnectionFitter(site)(spec);
}

/** Reuses a port lookup across one batch of fits on the same addressed bodies. */
export function createConnectionFitter(site: ConnectionSite) {
	let ports: ReturnType<typeof readPortIndex> | undefined;
	return (spec: ConnectionSpec): FitResult => {
		const [a, b] = spec.ends;
		ports ??= readPortIndex(site.bodies);
		const from = ports.get(readPortKey(a));
		const to = ports.get(readPortKey(b));
		if (!from || !to) return reject('missing port');
		return fitPair(connectionTypes.get(spec.kind), [from, to], site);
	};
}

/** Matches compatible pairs in catalog and port order, with the same fit as explicit placement. */
function matchPorts(site: ConnectionSite): readonly ConnectionSpec[] {
	return connectionTypes.rows.flatMap((type) =>
		type.pairs(site).flatMap((ports) => {
			if (!fitPair(type, ports, site).fits) return [];
			const [a, b] = ports;
			return [createSpec(type.id, [readPortRef(a), readPortRef(b)], 'suggested')];
		})
	);
}

/** The connection's fit and clearance verdict for the current site. */
function checkClearance(spec: ConnectionSpec, site: ConnectionSite) {
	const fit = fitConnection(spec, site);
	return fit.fits ? { clear: true as const } : { clear: false as const, reason: fit.reason };
}

/** The first registered connection type that fits a designer's ordered pair of ports. */
function placeConnection(site: ConnectionSite, a: PortRef, b: PortRef): ConnectionSpec | undefined {
	const fit = createConnectionFitter(site);
	for (const { id } of connectionTypes.rows) {
		const candidate = createSpec(id, [a, b], 'placed');
		if (fit(candidate).fits) return candidate;
	}
	return undefined;
}

/** Removes blocked or orphaned placements. Persist the returned list after an occupancy edit. */
function pruneConnections(site: ConnectionSite, placed: readonly ConnectionSpec[]) {
	const fit = createConnectionFitter(site);
	return placed.filter((spec) => spec.source === 'placed' && fit(spec).fits);
}

/** Matches and checks ports, creates placed specs and prunes them after occupancy changes. */
export const moduleConnections = Object.freeze({
	matchPorts,
	checkClearance,
	placeConnection,
	pruneConnections
});
