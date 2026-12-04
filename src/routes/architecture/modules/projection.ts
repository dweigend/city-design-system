import type { Vec3 } from '../../../lib/core/geometry';
import { projectStructure } from '../../../lib/scene/structure-projection';
import { moduleStudySurfaces } from '../../../lib/scene/architecture-projection';
import { resolveSurfaces, type Drawable } from '../../../lib/scene/surface';
import { defaults } from '../../../config/module-study';
import { readConnections, type ConnectionSpec } from './connections';
import type { StudyState } from './example';
import { indexPorts, readBodyPatches, readModuleBodies, refKey, type PortRef } from './modules';
import { readGrowthCells } from './occupancy';
import { createStudyObject } from './parts';
import type { Site } from './site';
import { readLoadPath } from './structure';

/** Display choices of the study. */
export type StudyView = Readonly<{
	system: string;
	suggestions: boolean;
	guide: boolean;
	selected?: string;
	picked?: PortRef;
	rejected?: PortRef;
}>;

/** Everything derived from the site and the built state in one pass: bodies, growth cells,
 * connections and the load path of the chosen system. */
export function readStudy(site: Site, state: StudyState, view: StudyView) {
	const { occupancy } = state;
	const bodies = readModuleBodies(site, occupancy);
	const growth = readGrowthCells(site, occupancy).map((cell) => readBodyPatches(site, [cell]));
	const connectionSite = { site, occupancy, bodies };
	const connections = readConnections(connectionSite, state.placed, view.suggestions);
	const loadPath = readLoadPath(view.system, connectionSite, connections);
	return { bodies, growth, connections, connectionSite, loadPath };
}

/** The lattice edges as faint lines: the construction guide (GRID-8). */
function projectGuide(site: Site): Drawable {
	const positions = new Map(site.lattice.nodes.map(({ id, position }) => [id, position]));
	const strokeSegments = site.lattice.edges.flatMap(({ from, to }) => [
		...(positions.get(from) as Vec3),
		...(positions.get(to) as Vec3)
	]);
	const color = '--blueprint';
	return {
		id: 'module-study-guide',
		shape: { kind: 'mesh', positions: [], indices: [] },
		color,
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: { color, width: defaults.guideStrokePx, opacity: defaults.guideOpacity, hidden: 0 }
	};
}

/** Frame members (frame system only), plinths, bodies, growth cells, connections, port
 * markers and, when switched on, the grid guide. */
export function projectStudy(site: Site, state: StudyState, view: StudyView): Drawable[] {
	const study = readStudy(site, state, view);
	const ports = indexPorts(study.bodies);
	const port = (ref?: PortRef) => (ref ? ports.get(refKey(ref)) : undefined);
	const object = createStudyObject({
		parcels: site.parcels,
		bodies: study.bodies,
		selected: view.selected,
		unsupported: study.loadPath.unsupported,
		growth: study.growth,
		connections: study.connections,
		picked: port(view.picked),
		rejected: port(view.rejected)
	});
	const parts = resolveSurfaces(object, moduleStudySurfaces).map((part) =>
		part.id.startsWith('ghost/') ? { ...part, fillAlpha: defaults.ghostOpacity } : part
	);
	const frame =
		view.system === 'frame'
			? projectStructure(study.loadPath.graph, { supportPlacement: 'above-ground' })
			: [];
	return [...frame, ...parts, ...(view.guide ? [projectGuide(site)] : [])];
}

/** Placed connections that still fit the current state. */
export function prunePlaced(site: Site, state: StudyState): readonly ConnectionSpec[] {
	const connectionSite = {
		site,
		occupancy: state.occupancy,
		bodies: readModuleBodies(site, state.occupancy)
	};
	const kept = new Set(
		readConnections(connectionSite, state.placed, false).map(({ spec }) => spec.id)
	);
	return state.placed.filter(({ id }) => kept.has(id));
}
