import {
	crossProduct,
	displacement,
	dotProduct,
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
import type { Parcel } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';
import { readLoopCenter } from '../../../lib/domain/address-space';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import type { BodyPatch, ModuleBody, PortRole } from '../../../lib/domain/module-body';

/** Geometry slots of the study; scene-side surfaces assign color and material. */
export const moduleSlots = [
	'plinth',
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
export function bodyMesh(
	patches: readonly Pick<BodyPatch, 'inset' | 'vertices' | 'triangles'>[]
): Mesh {
	const mesh: Mesh = { positions: [], indices: [] };
	for (const { inset, vertices, triangles } of patches) {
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

/** A thin tab on a port: its aperture scaled about the centre and lifted off the face. */
export function portMarker(port: ObjectPort<PortRole>): Mesh {
	const ratio = defaults.portMarkerRatio;
	const loop = port.aperture.map(([u, v]) => readPortPoint(port.frame, [u * ratio, v * ratio]));
	const lifted = loop.map((point) =>
		sum(point, scaled(port.frame.normal, defaults.portMarkerDepthM))
	);
	return loftMesh(loop, lifted);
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

/** Plinths, module bodies, growth cells, connections and port markers as one placeable object
 * with named slots. */
export function createStudyObject(scene: StudyScene) {
	const parts: Part[] = [
		...scene.parcels.map(({ id, corners, baseZ }) => ({
			id: `plinth/${id}`,
			slot: 'plinth' as const,
			shape: {
				kind: 'prism' as const,
				polygon: corners.map(({ position }) => position),
				base: baseZ - defaults.plinthDepthM,
				top: baseZ
			}
		})),
		...scene.bodies.map(({ id, patches }) =>
			meshPart(`module/${id}`, bodySlot(scene, id), bodyMesh(patches))
		),
		...scene.growth.map((patches, i) => meshPart(`ghost/${i}`, 'ghost', bodyMesh(patches))),
		...scene.connections.map(({ spec, fit }) =>
			meshPart(spec.id, spec.kind === 'gangway' ? 'gangway' : 'collar', loftMesh(fit.from, fit.to))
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
