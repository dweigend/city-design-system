/** Module: Resolves placed and suggested connections with the shared connection catalog. */

import {
	createConnectionFitter,
	moduleConnections,
	readConnectionKey,
	type ConnectionSite,
	type ConnectionSpec,
	type FittedConnection
} from '../../domain/module-connection';
import { readPortKey, type PortRef } from '../../domain/module-body';

/** Existing placements and an optional ordered pair for an explicit placement. Suggestions are discarded from the placement input. */
export type ConnectionInput = Readonly<{
	site: ConnectionSite;
	placed: readonly ConnectionSpec[];
	ends?: readonly [PortRef, PortRef];
}>;

/** Persistent placements after pruning, with the fitted connections for the current view. */
export type ConnectionLayout = Readonly<{
	placed: readonly ConnectionSpec[];
	connections: readonly FittedConnection[];
	placement?: ConnectionSpec;
}>;

function readAvailableRequests({ site, placed, ends }: ConnectionInput) {
	const occupied = new Set(site.occupiedPorts?.map(readPortKey));
	const isAvailable = (ends: readonly PortRef[]) =>
		ends.every((end) => !occupied.has(readPortKey(end)));
	return {
		placed: placed.filter((spec) => spec.source === 'placed' && isAvailable(spec.ends)),
		ends: ends && isAvailable(ends) ? ends : undefined,
		isAvailable
	};
}

function connect(
	input: ConnectionInput,
	{ suggestions }: Readonly<{ suggestions: boolean }>
): ConnectionLayout {
	const { site } = input;
	const { placed, ends, isAvailable } = readAvailableRequests(input);
	const readFit = createConnectionFitter(site);
	const fit = (spec: ConnectionSpec): readonly FittedConnection[] => {
		const result = readFit(spec);
		return result.fits ? [{ spec, fit: result }] : [];
	};
	const kept: FittedConnection[] = [];
	const taken = new Set<string>();
	for (const spec of placed) {
		const key = readConnectionKey(spec.ends);
		if (taken.has(key)) continue;
		const fitted = fit(spec);
		if (!fitted.length) continue;
		kept.push(...fitted);
		taken.add(key);
	}
	const placement =
		ends && !taken.has(readConnectionKey(ends))
			? moduleConnections.placeConnection(site, ...ends)
			: undefined;
	if (placement) {
		kept.push(...fit(placement));
		taken.add(readConnectionKey(placement.ends));
	}
	const matches = suggestions
		? moduleConnections.matchPorts(site).filter(({ ends }) => {
				const key = readConnectionKey(ends);
				if (taken.has(key) || !isAvailable(ends)) return false;
				taken.add(key);
				return true;
			})
		: [];
	return {
		placed: kept.map(({ spec }) => spec),
		connections: [...kept, ...matches.flatMap(fit)],
		placement
	};
}

/** Fits placements and optional suggestions. Persist `placed` after changing occupancy. */
export const architectureConnections = Object.freeze({ connect });

export {
	/** Selects the shortest eligible port pair with a clear span. */
	readSpanCandidate,
	/** Checks that all vertices of a span solid lie inside its face planes. */
	validateSpanSolid,
	/** Builds a fitted span and checks it against surrounding body material. */
	buildBodySpan,
	/** Stable span ID from its pair of addressed endpoints. */
	readSpanId
} from './body-span';
