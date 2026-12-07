import { bounds, size, type Vec3 } from '../../core/geometry';
import { PlaceableObject } from '../../core/object';
import {
	createFrameBayObject,
	readMemberPrimary,
	readMemberSection,
	readMemberSlot,
	type GravityResult,
	type JointLoad,
	type MemberGraph
} from '../../domain/structure';
import { resolveSurfaces, type SurfaceAssignment } from '../surface';
import { markerSurfaces, memberAppearance, utilizationBand, type AxialBand } from './appearance';
import { structureFocusPreset, type StructureView } from './focus';
import { markers, type MarkerSizing, type SupportPlacement } from './markers';

type Options = Readonly<{
	view?: StructureView;
	analysis?: GravityResult;
	/** IDs with an explicit tensile estimate in the supplied analysis. */
	tensionMembers?: ReadonlySet<string>;
	arrows?: readonly JointLoad[];
	supports?: boolean;
	supportPlacement?: SupportPlacement;
	markerSizing?: Partial<MarkerSizing>;
	toLocal?: (position: Vec3) => Vec3;
}>;

// Exact arithmetic: +Z faces out of a support seat in ground-aligned metric coordinates.
const supportNormal: Vec3 = /* Exact arithmetic: positive Z axis. */ [0, 0, 1];
// Exact arithmetic: an empty object occupies zero meters on both ground axes.
const emptyExtents = /* Exact arithmetic: empty extent along both axes. */ [0, 0] as const;

function axialBand(axialKN: number | null | undefined, tensile = false): AxialBand {
	if (!axialKN) return 'unloaded';
	return tensile ? 'tension' : 'compression';
}

function memberBatches(graph: MemberGraph, positions: ReadonlyMap<string, Vec3>, options: Options) {
	const groups = new Map<
		string,
		{ memberIds: string[]; segments: number[]; primary: boolean; band?: number | AxialBand }
	>();
	const view = options.view ?? 'all';
	const { readFocusChoice, readFocusLevel } = structureFocusPreset;
	const levels = {
		primary: readFocusLevel(view, 'primary-members'),
		secondary: readFocusLevel(view, 'secondary-members')
	};
	const mode = readFocusChoice(view).analysis;
	const estimates = mode && new Map(options.analysis?.members.map((entry) => [entry.id, entry]));
	for (const member of graph.members) {
		const { id, from, to, section } = member;
		const primary = readMemberPrimary(graph, member);
		const classification = primary ? 'primary' : 'secondary';
		if (levels[classification] === 'hidden') continue;
		const estimate = estimates ? estimates.get(id) : undefined;
		const band =
			mode === 'axial'
				? axialBand(estimate?.axialKN, options.tensionMembers?.has(id))
				: utilizationBand(estimate?.utilization ?? null);
		const sectionPrimary = readMemberSection(graph, section).primary ?? false;
		const suffix = primary === sectionPrimary ? '' : `/${classification}`;
		const slot = `${readMemberSlot(member)}/${band ?? 'neutral'}${suffix}`;
		let group = groups.get(slot);
		if (!group) {
			group = { memberIds: [], segments: [], primary, band };
			groups.set(slot, group);
		}
		group.memberIds.push(id);
		group.segments.push(...(positions.get(from) as Vec3), ...(positions.get(to) as Vec3));
	}
	return groups;
}

/** Projects metric members grouped by role, section and analysis band through the object
 * and surface contracts. Returns fresh drawables without modifying the graph. Support pads
 * are shown by default. Supply scaled joint loads to draw force arrows and reactions. */
export function projectStructure(graph: MemberGraph, options: Options = {}) {
	const positions = new Map(
		graph.joints.map(({ id, position }) => [id, options.toLocal?.(position) ?? position])
	);
	const extents = bounds([...positions.values()]);
	const [width, depth] = extents ? size(extents) : emptyExtents;
	const groups = memberBatches(graph, positions, options);
	const arrows = options.arrows;
	const markerParts = markers(
		graph,
		positions,
		arrows,
		arrows && options.analysis,
		options.supports,
		options.markerSizing,
		options.supportPlacement
	);
	const markersPresent = Object.entries(markerParts).flatMap(([slot, marker]) => {
		const shape = marker.shape();
		return shape ? [[slot, shape] as const] : [];
	});
	const members = Array.from(groups, ([slot, { memberIds, segments }]) => {
		const { parts } = createFrameBayObject(slot, graph, {
			memberIds,
			toLocal: (position, id) => positions.get(id) ?? position
		});
		const shape = parts[0]?.shape;
		if (shape?.kind !== 'mesh') throw new Error('Expected one structural member mesh');
		return [slot, { ...shape, segments }] as const;
	});
	const slots = [...members, ...markersPresent];
	const object = PlaceableObject.create({
		id: 'structural-frame',
		slots: slots.map(([slot]) => slot),
		parts: slots.map(([slot, { positions, indices }]) => ({
			id: `structure/${slot}`,
			slot,
			shape: { kind: 'mesh', positions, indices }
		})),
		footprint: { width, depth },
		anchors: graph.joints
			.filter(({ support }) => support !== 'free')
			.map(({ id }) => ({
				name: id,
				position: positions.get(id) as Vec3,
				normal: supportNormal
			}))
	});
	const assignment: SurfaceAssignment = {
		...Object.fromEntries(
			Array.from(groups, ([slot, { primary, band }]) => [slot, memberAppearance(primary, band)])
		),
		...Object.fromEntries(
			markersPresent.map(([slot]) => [slot, markerSurfaces[slot as keyof typeof markerSurfaces]])
		)
	};
	return resolveSurfaces(object, assignment).map((part, i) => ({
		...part,
		...(i < members.length && { strokeSegments: members[i][1].segments })
	}));
}
