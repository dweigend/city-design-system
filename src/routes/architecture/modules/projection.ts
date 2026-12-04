import type { FacePatch } from '../../../lib/domain/address-space';
import { encodePair } from '../../../lib/core/ref';
import { latticeVariants } from '../../../lib/domain/city-volume';
import type { Vec3 } from '../../../lib/core/geometry';
import { projectStructure } from '../../../lib/scene/structure-projection';
import {
	projectModuleGuide,
	projectModuleStudyParts,
	projectSpatialModuleFrame,
	projectSpatialModuleGrowth
} from '../../../lib/scene/architecture-projection';
import type { Drawable } from '../../../lib/scene/surface';
import type { StudyState } from './example';
import {
	readBodyPatches,
	readFacing,
	readGrowthCells,
	readPortIndex,
	readModuleBodies,
	readPortKey,
	type BodyPatch,
	type ModuleBody,
	type Occupancy,
	type PortRef
} from '../../../lib/domain/module-body';
import { readStudyConnections } from './study-connections';
import { createStudyObject } from './parts';
import type { Site } from './study-site';
import { required } from '../../../lib/core/invariant';
import { architectureGraph, type BearResult } from '../../../lib/world/architecture-graph';
import type { ConnectionSpec, FittedConnection } from '../../../lib/domain/module-connection';
import type { GravityResult } from '../../../lib/domain/structure';
import { readUnsupportedModules } from '../../../lib/world/architecture-structure';

const bear = required(architectureGraph.get('bear'), 'bear operation');
const routeGravity = required(architectureGraph.get('gravity'), 'gravity operation');

/** Display choices of the study. */
export type StudyView = Readonly<{
	system: string;
	suggestions: boolean;
	guide: boolean;
	generated?: boolean;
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

function spatialLattice(site: Site) {
	return !latticeVariants.some((id) => id === site.latticeVariant);
}

function readStudyGrowth(site: Site, occupancy: Occupancy) {
	const offered = readGrowthCells(site, occupancy);
	if (!spatialLattice(site)) return offered.map((cell) => readBodyPatches(site, [cell]));
	return offered.map((cell) =>
		site.space.boundary(cell).map((patch) => ({ ...patch, cell, inset: patch.loop }))
	);
}

/** Runs the connect, bear and gravity operations of the canonical wiring. */
export function runStudy(
	connectionSite: Parameters<typeof bear.run>[0]['site'],
	state: Pick<StudyState, 'placed'>,
	view: Pick<StudyView, 'suggestions' | 'system'>
): StudyRun & { placed: readonly ConnectionSpec[] } {
	const { connections, placed } = readStudyConnections(
		{ site: connectionSite, placed: state.placed },
		view.suggestions
	);
	const bearing = bear.run({ site: connectionSite, connections }, { system: view.system });
	if (!bearing.ok) throw new RangeError(bearing.message);
	return { connections, placed, ...bearing.value, gravity: routeGravity.run(bearing.value).value };
}

/** Site and occupancy determine the pick and projection geometry. */
export function readStudyGeometry(
	site: Site,
	occupancy: Occupancy,
	bodies: readonly ModuleBody[] = readModuleBodies(site, occupancy)
) {
	return { bodies, growth: readStudyGrowth(site, occupancy) };
}

type StudyGeometry = ReturnType<typeof readStudyGeometry>;

/** Everything derived from the site and the built state in one pass: bodies, growth cells,
 * connections and the load path of the chosen system. A graph run supplies the connections,
 * bearings and gravity; without one, the same operations run directly. */
export function readStudy(
	site: Site,
	state: StudyState,
	view: StudyView,
	run?: StudyRun,
	geometry = readStudyGeometry(site, state.occupancy)
) {
	const { occupancy } = state;
	const { bodies, growth } = geometry;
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

function readPatchSegments(faces: readonly FacePatch[]) {
	const segments: number[] = [];
	const seen = new Set<string>();
	for (const { vertices, loop } of faces)
		for (const [i, a] of vertices.entries()) {
			const j = (i + 1) % vertices.length;
			const key = encodePair(a, vertices[j]);
			if (seen.has(key)) continue;
			seen.add(key);
			segments.push(...loop[i], ...loop[j]);
		}
	return segments;
}

/** One exterior layer is enough to read the shape of the spatial address space. */
function readSpatialGuideSegments(site: Site) {
	return readPatchSegments(
		site.space.cells.flatMap(({ faces }) =>
			faces.filter(({ across, normal }) => across === null && readFacing(normal) !== 'floor')
		)
	);
}

function readGrowthOutline(growth: readonly (readonly BodyPatch[])[], occupancy: Occupancy) {
	const patches = growth.flat();
	const offered = new Set(patches.map(({ cell }) => cell));
	const visible = patches.filter(
		({ across }) => across === null || (!offered.has(across) && !occupancy.has(across))
	);
	return readPatchSegments(visible);
}

function projectStudyFrame(
	study: ReturnType<typeof readStudy>,
	view: StudyView,
	detail?: 'spatial'
) {
	if (view.system !== 'frame') return [];
	return detail === 'spatial'
		? projectSpatialModuleFrame(study.loadPath.graph, study.bodies)
		: projectStructure(study.loadPath.graph, { supportPlacement: 'above-ground' });
}

/** Frame members (frame system only), plinths, bodies, growth cells, connections, port
 * markers and, when switched on, the grid guide. */
export function projectStudy(
	site: Site,
	state: StudyState,
	view: StudyView,
	run?: StudyRun,
	geometry?: StudyGeometry
): Drawable[] {
	const study = readStudy(site, state, view, run, geometry);
	const spatial = spatialLattice(site);
	const outlineGrowth = spatial || view.generated;
	const ports = view.picked || view.rejected ? readPortIndex(study.bodies) : undefined;
	const port = (ref?: PortRef) => (ref ? ports?.get(readPortKey(ref)) : undefined);
	const object = createStudyObject({
		parcels: site.parcels,
		bodies: study.bodies,
		selected: view.selected,
		unsupported: study.loadPath.unsupported,
		growth: outlineGrowth ? [] : study.growth,
		connections: study.connections,
		picked: port(view.picked),
		rejected: port(view.rejected)
	});
	const detail = spatial ? 'spatial' : undefined;
	const parts = [...projectStudyFrame(study, view, detail), ...projectModuleStudyParts(object)];
	if (outlineGrowth) {
		const growth = readGrowthOutline(study.growth, state.occupancy);
		if (growth.length) parts.push(projectSpatialModuleGrowth(growth));
	}
	if (!view.guide) return parts;
	const segments = spatial ? readSpatialGuideSegments(site) : readGuideSegments(site);
	return [...parts, projectModuleGuide(segments, detail)];
}
