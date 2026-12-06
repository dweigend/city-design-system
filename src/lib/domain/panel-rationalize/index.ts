/** Module: Inventories compatible planar panels without editing their profiles or IDs. */

import { defaults } from '../../../config/panel-rationalize';
import { matchProfile, type Limits } from './alignment';
import { angleLimit } from './angle';
import { copyProfile, readProfile, type Profile } from './profile';
import type {
	PanelArchetype,
	PanelArchetypeOptions,
	PanelArchetypeResult,
	PanelAssignment,
	PanelProfile,
	UnassignedPanel
} from './types';

export type {
	/** A stable ID, implicitly closed boundary and optional opening polygons in local XY meters. */
	PanelProfile,
	/** Optional inclusive length and angle bounds, archetype budget, and opt-in reflection. */
	PanelArchetypeOptions,
	/** Alignment from a representative profile to a member and its measured deviations. */
	PanelAssignment,
	/** Detached representative, stable member IDs, BOM count, and maximum member deviations. */
	PanelArchetype,
	/** An ID that could not be inventoried and the reason it was rejected. */
	UnassignedPanel,
	/** Ordered inventory and unassigned IDs, or a call-level invalid-options error. */
	PanelArchetypeResult
} from './types';

type Group = { profile: Profile; members: string[]; lengthM: number; angleRad: number };
type InventoryLimits = { limits: Limits; maxArchetypes: number };
const noDeviation = /* Exact arithmetic: a representative has zero deviation from itself. */ 0;

function entry({ profile, members, lengthM, angleRad }: Group): PanelArchetype {
	return {
		id: profile.panel.id,
		representative: copyProfile(profile.panel),
		memberPanelIds: members,
		count: members.length,
		maxEdgeLengthDeviationM: lengthM,
		maxAngleDeviationRad: angleRad
	};
}

function assignGroup(
	profile: Profile,
	groups: Group[],
	{ limits, maxArchetypes }: InventoryLimits
) {
	for (const group of groups) {
		const assignment = matchProfile(group.profile, profile, limits);
		if (assignment) return { group, assignment };
	}
	return groups.length < maxArchetypes ? addRepresentative(profile, groups) : undefined;
}

function comparePanelIds(a: PanelProfile, b: PanelProfile) {
	if (a.id < b.id) return -1;
	return Number(a.id > b.id);
}

function addRepresentative(profile: Profile, groups: Group[]) {
	const group: Group = { profile, members: [], lengthM: noDeviation, angleRad: noDeviation };
	groups.push(group);
	const assignment: PanelAssignment = {
		archetypeId: profile.panel.id,
		cyclicShift: /* Exact arithmetic: identical vertex order for the representative. */ 0,
		reversed: false,
		mirrored: false,
		rotationRad: /* Exact arithmetic: a representative aligns with itself. */ 0,
		maxEdgeLengthDeviationM: noDeviation,
		maxAngleDeviationRad: noDeviation
	};
	return { group, assignment };
}

function readLimits(options: PanelArchetypeOptions): InventoryLimits | undefined {
	const {
		lengthToleranceM = defaults.lengthToleranceM,
		angleToleranceRad = defaults.angleToleranceRad,
		maxArchetypes = defaults.maxArchetypes,
		allowMirror = false
	} = options;
	const tolerances = [lengthToleranceM, angleToleranceRad];
	if (!tolerances.every((tolerance) => Number.isFinite(tolerance) && tolerance >= 0))
		return undefined;
	if (!Number.isSafeInteger(maxArchetypes) || maxArchetypes < 0) return undefined;
	if (typeof allowMirror !== 'boolean') return undefined;
	return {
		limits: { lengthM: lengthToleranceM, angle: angleLimit(angleToleranceRad), allowMirror },
		maxArchetypes
	};
}

function readUniqueProfile(panel: PanelProfile, nextId: string | undefined) {
	const panelId = panel.id;
	if (!panelId) return { panelId, code: 'invalid-id' } as const;
	if (nextId === panelId) return { panelId, code: 'duplicate-id' } as const;
	return readProfile(panel) ?? ({ panelId, code: 'invalid-profile' } as const);
}

/** Inventories an unordered panel set, visiting IDs in ascending UTF-16 order. Assigns each
 * valid panel to the first compatible representative or uses it to start a new archetype if there
 * is room. The budget limits this first-fit inventory. Each member is measured against its
 * representative, so chained matches never extend the tolerances. A zero budget is valid.
 * The inventory describes repeated facade and shell profiles (FORM-2, FORM-16) and retains
 * individual panel IDs for passports (GROW-7).
 *
 * Rings must be simple with finite coordinates and nonzero area. Straight runs are preserved.
 * Openings must be strictly contained and disjoint. Role, boundary vertex count and opening count
 * must agree. Either winding is accepted. Alignments try direct before mirrored, then the lowest
 * member vertex index first. Corresponding edge lengths and interior angles must be within the
 * inclusive tolerances. The first edge and vertex fix the alignment for opening placement, also
 * bounded by the length tolerance. Openings match one-to-one, with index order breaking ties.
 *
 * Geometry is read in its 2D local plane. Comparisons use Float64, with no added tolerance at
 * numerical boundaries. Results are detached. Each rejected ID appears once in `unassigned`,
 * including every ID with duplicate records. The archetype ID is its representative's panel ID.
 */
export function readPanelArchetypes(
	panels: readonly PanelProfile[],
	options: PanelArchetypeOptions = {}
): PanelArchetypeResult {
	const settings = readLimits(options);
	if (!settings) return { ok: false, code: 'invalid-options' };
	const ordered = [...panels].sort(comparePanelIds);
	const groups: Group[] = [];
	const assignments = new Map<string, PanelAssignment>();
	const unassigned: UnassignedPanel[] = [];
	for (const [i, panel] of ordered.entries()) {
		const panelId = panel.id;
		if (ordered[i - 1]?.id === panelId) continue;
		const profile = readUniqueProfile(panel, ordered[i + 1]?.id);
		if ('code' in profile) {
			unassigned.push(profile);
			continue;
		}
		const match = assignGroup(profile, groups, settings);
		if (!match) {
			unassigned.push({ panelId, code: 'archetype-limit' });
			continue;
		}
		const { group, assignment } = match;
		group.members.push(panelId);
		group.lengthM = Math.max(group.lengthM, assignment.maxEdgeLengthDeviationM);
		group.angleRad = Math.max(group.angleRad, assignment.maxAngleDeviationRad);
		assignments.set(panelId, assignment);
	}
	return { ok: true, archetypes: groups.map(entry), assignments, unassigned };
}
