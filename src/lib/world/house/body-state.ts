import { bounds, convexHull, size, type Vec2, type Vec3 } from '../../core/geometry';
import {
	readBodyFaces,
	readBodyPatchTriangles,
	readInfrastructurePorts,
	readWaterStorage,
	type CutPortRecord,
	type ModuleBody,
	type PortRef,
	type PrismOpening
} from '../../domain/module-body';
import type { PhysicalBearing } from '../architecture-structure';
import type {
	BodyId,
	HouseBodyGeometry,
	HouseShellGeometry,
	HouseSpanGeometry,
	MassOptions,
	PartReading,
	PortSide,
	Role
} from './contract';
import type { ShellMaterial } from './shell-faces';

const bodyPocketSlot = 'pocket';

export type PlacedBody = Readonly<{
	id: BodyId;
	role: Role;
	type: MassOptions['type'];
	slot: string;
	module: ModuleBody;
	stories: number;
	/** Local design axes, independent of the current bounding box. */
	pose: Readonly<{ origin: Vec3; east: Vec3; north: Vec3; up: Vec3 }>;
	dimensions: Vec3;
	profile: readonly Vec2[];
	storyPose?: Readonly<{ angle: number; setbackM: number }>;
	hostId?: BodyId;
	attachedSide?: PortSide;
	through: readonly BodyId[];
}>;

type BodyEntry = { role: Role; placed?: PlacedBody };
export type BodyRegistry = ReadonlyMap<BodyId, BodyEntry>;

export type SpanContact = Readonly<{
	id: string;
	from: BodyId;
	to: BodyId;
	contacts: readonly [Vec3, Vec3];
	seats: readonly Vec3[];
	key: string;
	material: readonly HouseSpanGeometry['faces'][];
	clearance: readonly HouseSpanGeometry['faces'][];
	ends: readonly [PortRef, PortRef];
}>;

export type FittedShell = Readonly<{
	geometry: HouseShellGeometry;
	material: ShellMaterial['pieces'];
}>;

export type BodyState = {
	entries: Map<BodyId, BodyEntry>;
	shells: (FittedShell & { part: PartReading['part'] })[];
	spans: HouseSpanGeometry[];
	cutPorts: CutPortRecord[];
	openings: PrismOpening[];
	voidFaces: (readonly Vec3[])[];
	physicalBearings: Map<BodyId, PhysicalBearing>;
	spanContacts: SpanContact[];
};

export function createBodyState(): BodyState {
	return {
		entries: new Map(),
		shells: [],
		spans: [],
		cutPorts: [],
		openings: [],
		voidFaces: [],
		physicalBearings: new Map(),
		spanContacts: []
	};
}

export function readPlacedBodies(entries: BodyRegistry): PlacedBody[] {
	return [...entries.values()].flatMap(({ placed }) => (placed === undefined ? [] : [placed]));
}

export function readBodyPoints({ module }: PlacedBody) {
	return module.patches.flatMap(({ inset }) => inset);
}

export function readBodyBounds(placed: PlacedBody) {
	const extent = bounds(readBodyPoints(placed));
	if (!extent) throw new RangeError(`Body ${placed.id} has no placed faces`);
	return extent;
}

export function readBodyFootprint(placed: PlacedBody) {
	return convexHull(readBodyPoints(placed).map(([east, north]): Vec2 => [east, north]));
}

function readBodyGeometry(placed: PlacedBody): HouseBodyGeometry {
	const { id, role, type, slot, module, stories } = placed;
	const faces = readBodyFaces(module, { frame: 'world', slot, pocketSlot: bodyPocketSlot });
	const extent = readBodyBounds(placed);
	const polygonalFaces = module.patches.flatMap<readonly Vec3[]>(({ holes, inset, ...patch }) =>
		holes?.length ? readBodyPatchTriangles({ ...patch, inset, holes }) : [inset]
	);
	return {
		id,
		role,
		type,
		slot,
		stories,
		bounds: extent,
		footprintM: readBodyFootprint(placed),
		elevationM: extent.min[2],
		heightM: size(extent)[2],
		faces:
			type === 'prism'
				? faces.map((face) => (face.id.face === 'top' ? { ...face, slot: 'roof' } : face))
				: faces,
		polygonalFaces,
		infrastructurePorts: readInfrastructurePorts(module),
		waterStorage: readWaterStorage(module)
	};
}

export function readBodyGeometryPhase(state: BodyState) {
	return {
		bodies: readPlacedBodies(state.entries).map(readBodyGeometry),
		shells: state.shells.map(({ geometry }) => geometry),
		spans: state.spans
	};
}
