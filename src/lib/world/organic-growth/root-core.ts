import { defaults } from '../../../config/organic-growth';
import { displacement, isFiniteVector, type Bounds3, type Vec3 } from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import { readBranchRadii } from '../../domain/branching-growth';
import {
	createMemberGraph,
	runGravity,
	type JointLoad,
	type MemberSection,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import {
	readBearingStratum,
	readClearSegment,
	type SoilColumn,
	type SubsurfaceObstacle
} from '../../domain/subsurface';
import type { VolumeFoundation } from '../../domain/volume-passport';

export type RootSeat = Readonly<{
	address: string;
	position: Vec3;
	loadKn: number;
	feeders?: readonly Readonly<{ address: string; position: Vec3; loadKn: number }>[];
}>;

type Segment = Readonly<{
	id: string;
	from: StructuralJoint;
	to: StructuralJoint;
	parentId: string | null;
	loadKn: number;
}>;

function readRootSegments(seat: RootSeat, groundZ: number, toeZ: number) {
	const joint = (name: string, position: Vec3, support: StructuralJoint['support'] = 'free') => ({
		id: encodeKey([seat.address, name]),
		position,
		support
	});
	const [x, y] = seat.position;
	const top = joint('seat', seat.position);
	const base = joint('datum', [x, y, groundZ]);
	const toe = joint('bearing', [x, y, toeZ], 'pinned');
	const socket = encodeKey([seat.address, 'buttress']);
	const stem = encodeKey([seat.address, 'core']);
	const feeders = (seat.feeders ?? []).map((item): Segment => ({
		id: encodeKey([seat.address, 'feeder', item.address]),
		from: joint(encodeKey(['feeder', item.address]), item.position),
		to: top,
		parentId: stem,
		loadKn: item.loadKn
	}));
	const segments: readonly Segment[] = [
		{
			id: socket,
			from: base,
			to: toe,
			parentId: null,
			loadKn: /* Exact arithmetic: no independent load at the footing joint. */ 0
		},
		{ id: stem, from: top, to: base, parentId: socket, loadKn: seat.loadKn },
		...feeders
	];
	return { segments, toe };
}

function readLoadCase(segments: readonly Segment[], radii: ReadonlyMap<string, number>) {
	const joints = new Map<string, StructuralJoint>();
	const members: StructuralMember[] = [];
	const loads: JointLoad[] = [];
	const sections: Record<string, MemberSection> = {};
	for (const { id, from, to, loadKn } of segments) {
		const radius = radii.get(id) ?? defaults.rootCoreMinimumRadiusM;
		joints.set(from.id, from);
		joints.set(to.id, to);
		members.push({ id, from: from.id, to: to.id, section: id, role: 'column' });
		sections[id] = {
			widthM: 2 * radius,
			areaM2: Math.PI * radius * radius,
			primary: true,
			referenceStressKPa: defaults.rootCoreCompressionKpa
		};
		if (loadKn > 0) loads.push({ joint: from.id, forceKN: loadKn });
	}
	const structure = { joints: [...joints.values()], members, definitions: { sections } };
	const gravity = runGravity(createMemberGraph(structure), loads);
	return { structure, loads, gravity };
}

function validateRootLoad({
	address,
	position,
	loadKn
}: Pick<RootSeat, 'address' | 'position' | 'loadKn'>) {
	if (typeof address !== 'string' || !address.trim())
		throw new RangeError('Expected a named root load address');
	if (!isFiniteVector(position, 3)) throw new RangeError('Invalid root seat position');
	if (typeof loadKn !== 'number' || !Number.isFinite(loadKn) || loadKn < 0)
		throw new RangeError('Invalid root gravity load');
}

export function validateRootSeat(seat: RootSeat, groundZ = -Infinity) {
	validateRootLoad(seat);
	const seen = new Set<string>();
	for (const item of seat.feeders ?? []) {
		validateRootLoad(item);
		if (seen.has(item.address)) throw new RangeError('Duplicate root feeder address');
		seen.add(item.address);
		if (item.position[2] <= seat.position[2])
			throw new RangeError('Root feeders must deliver their loads downward to the elevated seat');
	}
	if (seat.position[2] <= groundZ) throw new RangeError('RootDown requires a named elevated seat');
}

function buildRootParts(segments: readonly Segment[], radii: ReadonlyMap<string, number>): Part[] {
	return segments.map(({ id, from, to }) => ({
		id,
		slot: 'root',
		shape: createSweptTube([from.position, to.position], {
			radius: radii.get(id) ?? defaults.rootCoreMinimumRadiusM,
			radialSegments: defaults.rootSectionSides
		}).body
	}));
}

function readCoreObstacle(id: string, a: Vec3, b: Vec3, radius: number): SubsurfaceObstacle {
	const at = (fn: typeof Math.min, shift: number): Vec3 => [
		fn(a[0], b[0]) + shift,
		fn(a[1], b[1]) + shift,
		fn(a[2], b[2]) + shift
	];
	const bounds: Bounds3 = { min: at(Math.min, -radius), max: at(Math.max, radius) };
	return { id, bounds };
}
export function buildRootDown(
	seat: RootSeat,
	column: SoilColumn,
	obstacles: readonly SubsurfaceObstacle[]
) {
	validateRootSeat(seat, column.groundZ);
	const grossLoad = seat.feeders?.reduce((load, feeder) => load + feeder.loadKn, seat.loadKn);
	const bearing = readBearingStratum(
		column,
		column.groundZ,
		defaults.rootCoreCompressionKpa,
		defaults.rootCoreSocketM
	);
	if (!bearing) throw new RangeError(`No competent root-core bearing at ${seat.address}`);
	const toeZ = bearing.topZ - defaults.rootCoreSocketM;
	const { segments, toe } = readRootSegments(seat, column.groundZ, toeZ);
	const demand = new Map(
		segments.map(({ id, from, to, loadKn }) => {
			const [dx, dy, dz] = displacement(from.position, to.position);
			return [id, (loadKn * Math.hypot(dx, dy, dz)) / (-dz * defaults.rootCoreCompressionKpa)];
		})
	);
	const radii = readBranchRadii(
		segments.map(({ id, parentId }) => ({
			id,
			parentId,
			radius: defaults.rootCoreMinimumRadiusM
		})),
		demand
	);
	const [buttress, core] = segments;
	const radius =
		defaults.rootCoreButtressRatio * (radii.get(core.id) ?? defaults.rootCoreMinimumRadiusM);
	radii.set(buttress.id, radius);
	const coreObstacles = segments.map(({ id, from, to }) => {
		if (
			!readClearSegment(
				from.position,
				to.position,
				obstacles,
				(radii.get(id) ?? radius) + defaults.rootClearanceM
			)
		)
			throw new RangeError(`RootDown intersects existing works at ${seat.address}`);
		return readCoreObstacle(id, from.position, to.position, radii.get(id) ?? radius);
	});
	const foundation: VolumeFoundation = {
		kind: 'root-core',
		bearingStratum: bearing.kind,
		depthM: column.groundZ - toeZ
	};
	return {
		address: seat.address,
		toe,
		foundation,
		pressureKpa: (grossLoad ?? seat.loadKn) / (Math.PI * radius * radius),
		radii: Object.fromEntries(radii),
		parts: buildRootParts(segments, radii),
		obstacles: coreObstacles,
		...readLoadCase(segments, radii)
	};
}
