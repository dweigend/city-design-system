import { placeConnection } from './connections';
import type { StudyState } from './example';
import { readModuleBodies, refKey, type PortRef } from './modules';
import { addCell, removeCell } from './occupancy';
import type { StudyHit } from './pick';
import { prunePlaced } from './projection';
import type { Site } from './study-site';

/** The built state and the transient picks of the page. */
export type StudySession = Readonly<{
	state: StudyState;
	selected?: string;
	picked?: PortRef;
	rejected?: PortRef;
}>;

/** Module tool: a growth cell joins the selected module when they share a face and the rights
 * permit, otherwise it starts a new module; a click on an unselected module selects it, a click
 * on the selected module removes the clicked cell; a miss clears the selection. */
export function clickModule(site: Site, session: StudySession, hit?: StudyHit): StudySession {
	const { state } = session;
	if (!hit) return { state };
	if (hit.kind === 'growth') {
		const added = addCell(site, state.occupancy, hit.cell, state.counter, session.selected);
		return { state: settle(site, state, added), selected: added.module };
	}
	if (hit.module !== session.selected) return { state, selected: hit.module };
	const removed = removeCell(site, state.occupancy, hit.cell, state.counter);
	const stays = [...removed.occupancy.values()].includes(hit.module);
	return { state: settle(site, state, removed), selected: stays ? hit.module : undefined };
}

/** The state after an occupancy change: placed connections that no longer fit are dropped at
 * once, so a later change never brings them back. */
function settle(
	site: Site,
	state: StudyState,
	{ occupancy, counter }: Pick<StudyState, 'occupancy' | 'counter'>
): StudyState {
	const next = { occupancy, counter, placed: state.placed };
	return { ...next, placed: prunePlaced(site, next) };
}

/** Connection tool: the first port click picks end A; the second places the first catalog type
 * that fits A and B, or marks B as rejected without setting anything. Picking the two ends of a
 * placed connection again removes it. A miss clears the picks. */
export function clickConnection(site: Site, session: StudySession, hit?: StudyHit): StudySession {
	const { state } = session;
	if (hit?.kind !== 'module') return { state };
	const port = { module: hit.module, socket: hit.socket };
	const first = session.picked;
	if (!first || refKey(first) === refKey(port)) return { state, picked: first ? undefined : port };
	const ends = [first, port].map(refKey).sort().join('|');
	const existing = state.placed.find((placed) => placed.ends.map(refKey).sort().join('|') === ends);
	if (existing)
		return { state: { ...state, placed: state.placed.filter((placed) => placed !== existing) } };
	const bodies = readModuleBodies(site, state.occupancy);
	const placed = placeConnection({ site, occupancy: state.occupancy, bodies }, first, port);
	if (!placed) return { state, rejected: port };
	return { state: { ...state, placed: [...state.placed, placed] } };
}
