import { frameStudyDefaults as defaults } from '../../../config/module-study';
import type { Occupancy } from '../../../lib/domain/module-body';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import type { Site } from './study-site';

// What the local-frame ensemble shows beside its bodies: raised gangways, their end bearings and
// the nominal slots each frame turns away from (#267).
const datum = /* Exact arithmetic: flat site datum in metres. */ 0;
const one = /* Exact arithmetic: unit step and loop successor. */ 1;

const half = /* Exact arithmetic: midpoint weight. */ 0.5;

/** The connectors the ensemble shows: a gangway on the ground storey would lie on the podium,
 * which is already the walkway there, so only raised gangways bridge between volumes (#267). */
export function readRaisedConnections(connections: readonly FittedConnection[]) {
	return connections.filter(
		({ spec, fit }) =>
			spec.kind !== 'gangway' ||
			Math.min(...fit.from.map((point) => point[2])) > datum + defaults.frameStudyStoreyM * half
	);
}

/** The nominal ground slot of every volume as packed XYZ segment pairs, just above the podium:
 * the bay each local frame turns and shifts away from, so the rotation reads (GRID-10, #267). */
export function readSlotOutlines(site: Site, occupancy: Occupancy): number[] {
	const lift = defaults.frameStudySlotLiftM;
	return [...occupancy.keys()].flatMap((id) => {
		const cell = site.space.cell(id);
		if (!cell || cell.level !== datum) return [];
		const floor = Math.min(...cell.faces.flatMap(({ loop }) => loop.map((point) => point[2])));
		const loop = cell.faces.find(({ loop }) => loop.every((point) => point[2] === floor))?.loop;
		return (loop ?? []).flatMap((point, i) => {
			const next = loop?.[(i + one) % loop.length] ?? point;
			return [point[0], point[1], floor + lift, next[0], next[1], floor + lift];
		});
	});
}
