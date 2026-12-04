import type { Vec3 } from '../../../lib/core/geometry';
import { projectStructure } from '../../../lib/scene/structure-projection';
import {
	projectModuleGuide,
	projectModuleStudyParts
} from '../../../lib/scene/architecture-projection';
import type { Drawable } from '../../../lib/scene/surface';
import type { StudyState } from './example';
import {
	readBodyPatches,
	readGrowthCells,
	readPortIndex,
	readModuleBodies,
	readPortKey,
	type PortRef
} from '../../../lib/domain/module-body';
import { readStudyConnections } from './study-connections';
import { createStudyObject } from './parts';
import type { Site } from './study-site';
import { required } from '../../../lib/core/invariant';
import { architectureGraph, type BearResult } from '../../../lib/world/architecture-graph';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import type { GravityResult } from '../../../lib/domain/structure';
import { readUnsupportedModules } from '../../../lib/world/architecture-structure';

const bear = required(architectureGraph.get('bear'), 'bear operation');
const routeGravity = required(architectureGraph.get('gravity'), 'gravity operation');

/** Display choices of the study. */
export type StudyView = Readonly<{
	system: string;
	suggestions: boolean;
	guide: boolean;
	selected?: string;
	picked?: PortRef;
	rejected?: PortRef;
}>;

/** Connections, bearings and gravity of the built state, as the architecture pipeline returns them. */
export type StudyRun = Readonly<{
	connections: readonly FittedConnection[];
	layout: BearResult['layout'];
	graph: BearResult['graph'];
	loads: BearResult['loads'];
	gravity: GravityResult;
}>;

/** Runs the connect, bear and gravity operations directly, for callers without a graph run. */
function runStudy(
	connectionSite: Parameters<typeof bear.run>[0]['site'],
	state: StudyState,
	view: StudyView
): StudyRun {
	const { connections } = readStudyConnections(
		{ site: connectionSite, placed: state.placed },
		view.suggestions
	);
	const bearing = bear.run({ site: connectionSite, connections }, { system: view.system });
	if (!bearing.ok) throw new RangeError(bearing.message);
	return { connections, ...bearing.value, gravity: routeGravity.run(bearing.value).value };
}

/** Everything derived from the site and the built state in one pass: bodies, growth cells,
 * connections and the load path of the chosen system. A graph run supplies the connections,
 * bearings and gravity; without one, the same operations run directly. */
export function readStudy(site: Site, state: StudyState, view: StudyView, run?: StudyRun) {
	const { occupancy } = state;
	const bodies = readModuleBodies(site, occupancy);
	const growth = readGrowthCells(site, occupancy).map((cell) => readBodyPatches(site, [cell]));
	const connectionSite = { site, occupancy, bodies };
	const { connections, layout, graph, loads, gravity } =
		run ?? runStudy(connectionSite, state, view);
	const loadPath = {
		system: view.system,
		graph,
		loads,
		gravity,
		unsupported: readUnsupportedModules(layout, occupancy, gravity)
	};
	return { bodies, growth, connections, connectionSite, loadPath };
}

/** The lattice edges as endpoint pairs for the construction guide (GRID-8). */
function readGuideSegments(site: Site) {
	const positions = new Map(site.lattice.nodes.map(({ id, position }) => [id, position]));
	return site.lattice.edges.flatMap(({ from, to }) => [
		...(positions.get(from) as Vec3),
		...(positions.get(to) as Vec3)
	]);
}

/** Frame members (frame system only), plinths, bodies, growth cells, connections, port
 * markers and, when switched on, the grid guide. */
export function projectStudy(
	site: Site,
	state: StudyState,
	view: StudyView,
	run?: StudyRun
): Drawable[] {
	const study = readStudy(site, state, view, run);
	const ports = readPortIndex(study.bodies);
	const port = (ref?: PortRef) => (ref ? ports.get(readPortKey(ref)) : undefined);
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
	const parts = projectModuleStudyParts(object);
	const frame =
		view.system === 'frame'
			? projectStructure(study.loadPath.graph, { supportPlacement: 'above-ground' })
			: [];
	return [...frame, ...parts, ...(view.guide ? [projectModuleGuide(readGuideSegments(site))] : [])];
}
