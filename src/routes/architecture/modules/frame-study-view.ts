import { frameStudyDefaults as defaults } from '../../../config/module-study';
import type { Occupancy } from '../../../lib/domain/module-body';
import { readGangwayRaised } from '../../../lib/world/architecture-studies';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import type { InspectorGroup } from '../../../lib/ui/inspector';
import { frameStudyRules, type FrameStudyRule } from './frame-study';
import type { Site } from './study-site';

// What the local-frame ensemble shows beside its bodies: raised gangways, their end bearings and
// the nominal slots each frame turns away from (#267).
const datum = /* Exact arithmetic: flat site datum in metres. */ 0;
const one = /* Exact arithmetic: unit step and loop successor. */ 1;

/** Raised gangways span between the volumes above the podium walkway (#267). */
export function readRaisedConnections(connections: readonly FittedConnection[]) {
	return connections.filter(
		(connection) => connection.spec.kind !== 'gangway' || readGangwayRaised(connection)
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

const ruleLabels: Readonly<Record<FrameStudyRule, string>> = {
	individual: 'Individual',
	zero: 'Zero',
	maximum: 'Maximum',
	polar: 'Polar',
	twist: 'Twist'
};

/** The controls of the local-frame ensemble: the rule that turns and shifts each frame (#300). */
export function readFrameStudyGroup(
	rule: FrameStudyRule,
	setRule: (rule: FrameStudyRule) => void
): InspectorGroup {
	return {
		id: 'frames',
		label: 'Frames',
		controls: [
			{
				id: 'rule',
				label: 'Frame rule',
				description:
					'Individual: a seeded turn per volume. Zero: shift only. Maximum: the largest turn. Polar: around each pivot. Twist: a steady turn along the chain.',
				kind: 'choice',
				default: frameStudyRules[0],
				value: rule,
				options: frameStudyRules.map((value) => ({ value, label: ruleLabels[value] })),
				onChange: (value) => {
					const next = frameStudyRules.find((entry) => entry === value);
					if (next) setRule(next);
				}
			}
		]
	};
}
