import type { Part } from '../../../lib/core/object';
import type { FacePatch } from '../../../lib/domain/address-space';
import { encodePair } from '../../../lib/core/ref';
import { latticeVariants } from '../../../lib/domain/city-volume';
import { measurePolygon, type Bounds3, type Vec2, type Vec3 } from '../../../lib/core/geometry';
import { defaults } from '../../../config/module-study';
import { readAddressEnvelope, readStudyGround } from './study-camera';
import { projectStructure } from '../../../lib/scene/structure-projection';
import {
	projectBodyGeometry,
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
import { createStudyObject, seatStudyBodies } from './parts';
import type { Site } from './study-site';
import { required } from '../../../lib/core/invariant';
import {
	architectureGraph,
	readFoundations,
	type BearResult,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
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
	/** The connect tool is active: suggested passages show as well. */
	connecting?: boolean;
	/** Without the guide, outline the height of the address space (the open module study). */
	envelope?: boolean;
	selected?: string;
	picked?: PortRef;
	rejected?: PortRef;
}>;

/** Connections, bearings and gravity of the built state, as the architecture pipeline returns them. */
export type StudyRun = Readonly<{
	connections: readonly FittedConnection[];
	foundations?: readonly Part[];
	layout: BearResult['layout'];
	graph: BearResult['graph'];
	loads: BearResult['loads'];
	gravity: GravityResult;
	/** Published body geometry, present once the graph places, shells, cuts or spans bodies. */
	geometry?: BodyModelGeometry;
}>;

function spatialLattice(site: Site) {
	return !latticeVariants.some((id) => id === site.latticeVariant);
}

function readStudyGrowth(site: Site, occupancy: Occupancy) {
	const offered = readGrowthCells(site, occupancy).filter((id) => site.space.cell(id)?.depth === 0);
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
): StudyRun & { placed: readonly ConnectionSpec[]; foundations: BearResult['foundations'] } {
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
	bodies: readonly ModuleBody[] = readModuleBodies(site, occupancy),
	foundations: readonly Part[] = readFoundations(site, occupancy)
) {
	return {
		bodies: seatStudyBodies(bodies, foundations, site.lattice),
		foundations,
		growth: readStudyGrowth(site, occupancy)
	};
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
	geometry?: StudyGeometry
) {
	const { occupancy } = state;
	const bodiesForStructure = geometry?.bodies ?? readModuleBodies(site, occupancy);
	const connectionSite = { site, occupancy, bodies: bodiesForStructure };
	const { connections, layout, graph, loads, gravity, foundations } =
		run ?? runStudy(connectionSite, state, view);
	const drawing = geometry ?? readStudyGeometry(site, occupancy, bodiesForStructure, foundations);
	const loadPath = {
		system: view.system,
		graph,
		loads,
		gravity,
		unsupported: readUnsupportedModules(layout, occupancy, gravity)
	};
	return {
		...drawing,
		foundations: foundations ?? drawing.foundations,
		connections,
		connectionSite,
		loadPath
	};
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
	const { datumZ } = study.connectionSite.site.lattice;
	const frame =
		detail === 'spatial'
			? projectSpatialModuleFrame(study.loadPath.graph, study.bodies)
			: projectStructure(study.loadPath.graph, { supportPlacement: 'above-ground' });
	// The section uses the solid basement envelope to show the subgrade load path.
	if (!study.foundations.some(({ shape }) => shape.kind === 'prism' && shape.top < datumZ))
		return frame;
	return frame.map((part): Drawable => ({
		...part,
		section: { normal: [0, 0, -1], constant: datumZ }
	}));
}

const pairKey = ({ spec: { ends } }: FittedConnection) =>
	encodePair(ends[0].module, ends[1].module);
/** Plan area of a joint fragment; load joints sit in floor faces, so plan area ranks them. */
const loopArea = ({ fit }: FittedConnection) => Math.abs(measurePolygon(fit.from).area);

/** Placed connectors always show, and every load-bearing joint shows one collar in both tools
 * (FORM-5): on a lattice whose faces split one joint into many fragments, the largest fragment
 * stands for it, so the seam does not break into dashes. A suggested passage is an offer, not a
 * built joint; it shows only while the reader connects. */
function readShownConnections(connections: readonly FittedConnection[], view: StudyView) {
	const joints = new Map<string, FittedConnection>();
	for (const connection of connections) {
		if (connection.spec.source === 'placed' || connection.fit.role !== 'load') continue;
		const key = pairKey(connection);
		const held = joints.get(key);
		if (!held || loopArea(connection) > loopArea(held)) joints.set(key, connection);
	}
	const chosen = new Set(joints.values());
	return connections.filter(
		(connection) =>
			connection.spec.source === 'placed' ||
			chosen.has(connection) ||
			(view.connecting === true && connection.fit.role !== 'load')
	);
}

/** The faces a graph adds beyond the module bodies the study draws itself: shells, spans,
 * supports, span landings, reveals and collars. A carved body's mesh already has its
 * insertion pocket walls. Span landing pockets are carried separately by the graph. */
export function projectStudyAttachments(
	{ geometry }: Pick<StudyRun, 'geometry'> = {},
	bodies: readonly ModuleBody[] = []
): Drawable[] {
	if (!geometry) return [];
	const carved = new Set(bodies.filter(({ carved }) => carved).map(({ id }) => id));
	const landings = new Set(
		geometry.openings.filter(({ kind }) => kind === 'door').map(({ id }) => id)
	);
	const faces = geometry.faces.filter(
		({ role, parent, opening }) =>
			role !== 'exterior' &&
			(role !== 'pocket' || !carved.has(parent) || (opening !== null && landings.has(opening)))
	);
	return faces.length ? projectBodyGeometry({ ...geometry, faces }, []) : [];
}

/** The edges of a box above its base: the four posts and the top ring. */
function readEnvelopeSegments({ min, max }: Bounds3) {
	const corners: Vec2[] = [
		[min[0], min[1]],
		[max[0], min[1]],
		[max[0], max[1]],
		[min[0], max[1]]
	];
	return corners.flatMap(([x, y], i) => {
		const [nx, ny] = corners[(i + 1) % corners.length];
		return [x, y, min[2], x, y, max[2], x, y, max[2], nx, ny, max[2]];
	});
}

/** Without the grid guide, one faint outline shows how high the address space reaches, so the
 * storey setting reads even where no body fills it (GRID-8, #296). */
function projectAddressEnvelope(
	site: Site,
	study: Pick<ReturnType<typeof readStudy>, 'bodies' | 'foundations'>,
	view: StudyView
): Drawable | undefined {
	const envelope = readAddressEnvelope(site, readStudyGround(site, study, view.guide));
	if (!envelope) return undefined;
	const guide = projectModuleGuide(readEnvelopeSegments(envelope));
	return {
		...guide,
		id: 'module-study-envelope',
		stroke: {
			...required(guide.stroke, 'guide stroke'),
			width: defaults.addressEnvelopeStrokePx,
			opacity: defaults.addressEnvelopeOpacity
		}
	};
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
	const { object, stateById } = createStudyObject({
		parcels: site.parcels,
		space: site.space,
		datumZ: site.lattice.datumZ,
		focusGround: site.kind === 'carrier' && !view.guide,
		foundations: study.foundations,
		bodies: study.bodies,
		selected: view.selected,
		unsupported: study.loadPath.unsupported,
		growth: outlineGrowth ? [] : study.growth,
		connections: readShownConnections(study.connections, view),
		picked: port(view.picked),
		rejected: port(view.rejected)
	});
	const detail = spatial ? 'spatial' : undefined;
	const parts = [
		...projectStudyFrame(study, view, detail),
		...projectModuleStudyParts(object, stateById),
		...projectStudyAttachments(run, study.bodies)
	];
	if (outlineGrowth) {
		const growth = readGrowthOutline(study.growth, state.occupancy);
		if (growth.length) parts.push(projectSpatialModuleGrowth(growth));
	}
	if (!view.guide) {
		const envelope = view.envelope ? projectAddressEnvelope(site, study, view) : undefined;
		return envelope ? [...parts, envelope] : parts;
	}
	const segments = spatial ? readSpatialGuideSegments(site) : readGuideSegments(site);
	return [...parts, projectModuleGuide(segments, detail)];
}
