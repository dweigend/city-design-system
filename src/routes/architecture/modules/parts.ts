import {
	crossProduct,
	displacement,
	dotProduct,
	bounds,
	length,
	scaled,
	sum,
	type Vec3
} from '../../../lib/core/geometry';
import {
	PlaceableObject,
	readPortPoint,
	type ObjectPort,
	type Part
} from '../../../lib/core/object';
import { readLevelMatch, type CityLattice } from '../../../lib/domain/city-volume';
import type { Parcel } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';
import { readLoopCenter, type AddressSpace } from '../../../lib/domain/address-space';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import {
	moduleInsetM,
	type BodyPatch,
	type BodyPlacementParameters,
	type ModuleBody,
	type PortRole
} from '../../../lib/domain/module-body';

const half = /* Exact arithmetic: midpoint weight. */ 0.5;

/** Geometry slots of the study; scene-side surfaces assign color and material. */
export const moduleSlots = [
	'plinth',
	'upper-stratum',
	'lower-stratum',
	'foundation',
	'basement',
	'module',
	'selected',
	'unsupported',
	'ghost',
	'collar',
	'gangway',
	'port',
	'rejected'
] as const;

type Slot = (typeof moduleSlots)[number];
type Mesh = { positions: number[]; indices: number[] };

/** Appends a fan over a convex loop wound outward. */
function addFan(mesh: Mesh, loop: readonly Vec3[]) {
	const start = mesh.positions.length / 3;
	for (const point of loop) mesh.positions.push(...point);
	for (let i = 1; i + 1 < loop.length; i++) mesh.indices.push(start, start + i, start + i + 1);
}

/** The outward faces of a body as one mesh. */
export function bodyMesh(patches: readonly BodyPatch[]): Mesh {
	const mesh: Mesh = { positions: [], indices: [] };
	for (const { inset, vertices, triangles, trianglesM } of patches) {
		if (trianglesM) {
			for (const triangle of trianglesM) addFan(mesh, triangle);
			continue;
		}
		const start = mesh.positions.length / 3;
		for (const point of inset) mesh.positions.push(...point);
		for (const triangle of triangles)
			mesh.indices.push(...triangle.map((id) => start + vertices.indexOf(id)));
	}
	return mesh;
}

/** A closed solid between two loops with matching corners, faces turned away from its centre. */
export function loftMesh(from: readonly Vec3[], to: readonly Vec3[]): Mesh {
	const centre = readLoopCenter([...from, ...to]);
	const faces = [
		from,
		to,
		...from.map((point, i) => {
			const j = (i + 1) % from.length;
			return [point, from[j], to[j], to[i]];
		})
	];
	const mesh: Mesh = { positions: [], indices: [] };
	for (const face of faces) {
		const [a, b, c] = face;
		const normal = crossProduct(displacement(a, b), displacement(a, c));
		const outward = dotProduct(normal, displacement(centre, readLoopCenter(face))) >= 0;
		addFan(mesh, outward ? face : face.toReversed());
	}
	return mesh;
}

/** A thin tab on a port: its aperture scaled about the centre, rooted just inside the face
 * and lifted off it, so no side of the tab lies in the face plane. */
export function portMarker(port: ObjectPort<PortRole>): Mesh {
	const ratio = defaults.portMarkerRatio;
	const loop = port.aperture.map(([u, v]) => readPortPoint(port.frame, [u * ratio, v * ratio]));
	const root = loop.map((point) =>
		sum(point, scaled(port.frame.normal, -defaults.connectorEmbedM))
	);
	const lifted = loop.map((point) =>
		sum(point, scaled(port.frame.normal, defaults.portMarkerDepthM))
	);
	return loftMesh(root, lifted);
}

/** A connector loft reaching a little into both bodies, so its end caps never share a plane
 * with a body face and cannot flicker on the seam (FORM-5). */
export function connectorMesh(from: readonly Vec3[], to: readonly Vec3[]): Mesh {
	const axis = displacement(readLoopCenter(from), readLoopCenter(to));
	const span = length(axis);
	if (!span) return loftMesh(from, to);
	const reach = scaled(axis, defaults.connectorEmbedM / span);
	return loftMesh(
		from.map((point) => sum(point, scaled(reach, -1))),
		to.map((point) => sum(point, reach))
	);
}

const meshPart = (id: string, slot: Slot, { positions, indices }: Mesh): Part => ({
	id,
	slot,
	shape: { kind: 'mesh', positions, indices }
});

/** What the study object shows: parcels, bodies by state, growth cells, connections and port
 * markers. */
export type StudyScene = Readonly<{
	parcels: readonly Parcel[];
	space: AddressSpace;
	datumZ: number;
	focusGround: boolean;
	foundations: readonly Part[];
	bodies: readonly ModuleBody[];
	selected?: string;
	unsupported: ReadonlySet<string>;
	growth: readonly (readonly BodyPatch[])[];
	connections: readonly FittedConnection[];
	picked?: ObjectPort<PortRole>;
	rejected?: ObjectPort<PortRole>;
}>;

function bodySlot(scene: StudyScene, id: string): Slot {
	if (scene.unsupported.has(id)) return 'unsupported';
	return id === scene.selected ? 'selected' : 'module';
}

/** The ground block under the study: plinth and two soil strata, cut to the occupied bodies plus
 * a margin on a carrier site, or the whole parcels otherwise. */
export function readGroundSection(
	scene: Pick<StudyScene, 'parcels' | 'datumZ' | 'focusGround' | 'foundations' | 'bodies'>
) {
	const bearingZ = scene.foundations.reduce(
		(z, part) => (part.shape.kind === 'prism' ? Math.min(z, part.shape.base) : z),
		scene.datumZ - defaults.bearingStratumDepthM
	);
	const seamZ = bearingZ - defaults.bearingStratumDepthM;
	const bands = [
		['plinth', bearingZ, scene.datumZ],
		['upper-stratum', seamZ, bearingZ],
		['lower-stratum', seamZ - defaults.lowerStratumDepthM, seamZ]
	] as const;
	const occupied = scene.focusGround
		? bounds(scene.bodies.flatMap(({ patches }) => patches.flatMap(({ loop }) => loop)))
		: undefined;
	return scene.parcels.flatMap(({ id, corners }) => {
		const ring = corners.map(({ position }) => position);
		const x = ring.map(([x]) => x);
		const y = ring.map(([, y]) => y);
		const margin = defaults.carrierSectionMarginM;
		const polygon = occupied
			? rectangle(
					Math.max(Math.min(...x), occupied.min[0] - margin),
					Math.max(Math.min(...y), occupied.min[1] - margin),
					Math.min(Math.max(...x), occupied.max[0] + margin),
					Math.min(Math.max(...y), occupied.max[1] + margin)
				)
			: ring;
		return bands.map(([slot, base, top]): Part => ({
			id: `${slot}/${id}`,
			slot,
			shape: { kind: 'prism', polygon, base, top }
		}));
	});
}

function rectangle(west: number, south: number, east: number, north: number) {
	return [
		[west, south],
		[east, south],
		[east, north],
		[west, north]
	] as const;
}

function bodyParts(scene: StudyScene, { id, patches }: ModuleBody) {
	const below: BodyPatch[] = [];
	const above: BodyPatch[] = [];
	for (const patch of patches)
		((scene.space.cell(patch.cell)?.depth ?? 0) > 0 ? below : above).push(patch);
	return [
		...(above.length ? [meshPart(`module/${id}`, bodySlot(scene, id), bodyMesh(above))] : []),
		...(below.length ? [meshPart(`basement/${id}`, 'basement', bodyMesh(below))] : [])
	];
}

/** Seats the shared drawing and picking geometry on its bearing planes. A body without its own
 * placement drops each floor corner onto the plane its slot stands on. A placed body keeps its
 * fill and frame, so it moves down as a whole until its lowest corner meets the plane under its
 * lowest slot: a smaller height or a turned frame stays grounded instead of floating on the floor
 * inset (#296). */
export function seatStudyBodies(
	bodies: readonly ModuleBody[],
	foundations: readonly Part[],
	{ datumZ, levelHeightM }: Pick<CityLattice, 'datumZ' | 'levelHeightM'>
): readonly ModuleBody[] {
	if (!foundations.length) return bodies;
	const planes = new Set([datumZ]);
	for (const { shape } of foundations) if (shape.kind === 'prism') planes.add(shape.top);
	const elevations = [...planes];
	const planeAt = (z: number) => elevations.find((plane) => readLevelMatch(z, plane, levelHeightM));
	return bodies.map((body) =>
		body.placement
			? seatPlacedBody(body, body.placement, planeAt)
			: {
					...body,
					patches: body.patches.map((patch) => ({
						...patch,
						inset: patch.inset.map((point, index): Vec3 => {
							const z = planeAt(patch.loop[index][2]);
							return z === undefined ? point : [point[0], point[1], z];
						})
					}))
				}
	);
}

/** Drops a placed body by the lift its floor inset and its height fill leave under it, never
 * further: a frame offset upward stays a deliberate lift. */
function seatPlacedBody(
	body: ModuleBody,
	{ fill }: BodyPlacementParameters,
	planeAt: (z: number) => number | undefined
): ModuleBody {
	const slotZ = body.patches.flatMap(({ loop }) => loop.map(([, , z]) => z));
	const slotBase = Math.min(...slotZ);
	const bodyBase = Math.min(...body.patches.flatMap(({ inset }) => inset.map(([, , z]) => z)));
	const plane = planeAt(slotBase);
	if (plane === undefined || bodyBase <= plane) return body;
	const heightLift = (1 - fill[2]) * (Math.max(...slotZ) - slotBase) * half;
	const drop: Vec3 = [0, 0, -Math.min(bodyBase - plane, moduleInsetM + heightLift)];
	return {
		...body,
		patches: body.patches.map((patch) => ({
			...patch,
			inset: patch.inset.map((point) => sum(point, drop))
		}))
	};
}

/** Soil strata, founded module bodies, growth cells, connections and port markers. */
export function createStudyObject(scene: StudyScene) {
	const parts: Part[] = [
		...readGroundSection(scene),
		...scene.foundations,
		...scene.bodies.flatMap((body) => bodyParts(scene, body)),
		...scene.growth.map((patches, i) => meshPart(`ghost/${i}`, 'ghost', bodyMesh(patches))),
		...scene.connections.map(({ spec, fit }) =>
			meshPart(
				spec.id,
				spec.kind === 'gangway' ? 'gangway' : 'collar',
				connectorMesh(fit.from, fit.to)
			)
		),
		...(scene.picked ? [meshPart('port/picked', 'port', portMarker(scene.picked))] : []),
		...(scene.rejected ? [meshPart('port/rejected', 'rejected', portMarker(scene.rejected))] : [])
	];
	const xs = scene.parcels.flatMap(({ corners }) => corners.map(({ position: [x] }) => x));
	const ys = scene.parcels.flatMap(({ corners }) => corners.map(({ position: [, y] }) => y));
	return PlaceableObject.create({
		id: 'module-study',
		slots: moduleSlots,
		parts,
		footprint: {
			width: Math.max(...xs) - Math.min(...xs),
			depth: Math.max(...ys) - Math.min(...ys)
		},
		anchors: []
	});
}
