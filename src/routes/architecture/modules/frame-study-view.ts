import {
	defaults as studyDefaults,
	frameStudyDefaults as defaults
} from '../../../config/module-study';
import {
	displacement,
	length as measureLength,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../../lib/core/geometry';
import type { Part } from '../../../lib/core/object';
import { encodeKey } from '../../../lib/core/ref';
import { readLoopCenter } from '../../../lib/domain/address-space';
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

/** A bearing under each gangway end: a seat from the facade toward the other end, as wide as the
 * deck plus a margin, whose top carries the deck's underside (FORM-5). */
export function readEndBearings(connections: readonly FittedConnection[]): Part[] {
	return connections.flatMap(({ spec, fit }) =>
		spec.kind === 'gangway'
			? [
					readEndBearing(spec.id, 'from', fit.from, fit.to),
					readEndBearing(spec.id, 'to', fit.to, fit.from)
				]
			: []
	);
}

function readEndBearing(
	id: string,
	end: string,
	loop: readonly Vec3[],
	other: readonly Vec3[]
): Part {
	const underside = Math.min(...loop.map((point) => point[2]));
	const [first, last] = loop.filter((point) => point[2] === underside);
	const center = readLoopCenter(loop);
	const target = readLoopCenter(other);
	const along = unitVector([target[0] - center[0], target[1] - center[1], datum]);
	const across = displacement(first, last);
	const halfWidth = scaled(
		unitVector(across),
		measureLength(across) * defaults.frameStudyEndBearingWidthRatio * half
	);
	const foot = sum(
		[center[0], center[1], underside],
		scaled(along, -studyDefaults.connectorEmbedM)
	);
	const tip = sum(foot, scaled(along, defaults.frameStudyEndBearingDepthM));
	const polygon = [
		sum(foot, scaled(halfWidth, -one)),
		sum(foot, halfWidth),
		sum(tip, halfWidth),
		sum(tip, scaled(halfWidth, -one))
	].map(([x, y]): Vec2 => [x, y]);
	return {
		id: encodeKey([id, 'bearing', end]),
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon,
			base: underside - defaults.frameStudyEndBearingHeightM,
			top: underside
		}
	};
}
