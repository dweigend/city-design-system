import { defaults } from '../../../config/architecture-structure';
import { bounds, distance, interpolation, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { isAlteredBody, readFacing, type ModuleBody } from '../../domain/module-body';
import { memberSections, type MemberGraph } from '../../domain/structure';
import { pairKey } from './systems';

export const frameBarTypes = Object.freeze([
	'grid',
	'braced',
	'diagrid',
	'exoskeleton',
	'mast',
	'fanned-truss'
] as const);
type FrameBarType = (typeof frameBarTypes)[number];

/** One part and the one body it applies to. Multi-target resolution supplies one entry per body. */
export type FrameBarPart = Readonly<{
	id: string;
	type: FrameBarType;
	body: ModuleBody;
	bayM?: number;
	offsetM?: number;
}>;

/** A visible member in world XYZ meters with a stable segment ID. */
export type FrameBar = Readonly<{
	id: string;
	from: Vec3;
	to: Vec3;
	role: 'beam' | 'column' | 'brace';
}>;

type Segment = Omit<FrameBar, 'id'>;

function midpoint(from: Vec3, to: Vec3): Vec3 {
	return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
}

function pointKey(point: Vec3) {
	const quanta = point.map((value) => Math.round(value / defaults.barEndpointQuantumM));
	if (!quanta.every(Number.isSafeInteger))
		throw new RangeError('Frame bar endpoint exceeds metric precision');
	return JSON.stringify(quanta);
}

function ringSegments(ring: readonly Vec3[], role?: Segment['role']): Segment[] {
	return ring.map((from, index) => {
		const to = ring[(index + 1) % ring.length];
		return { from, to, role: role ?? (from[2] === to[2] ? 'beam' : 'column') };
	});
}

function readFaceRings(body: ModuleBody) {
	const altered = isAlteredBody(body);
	return body.patches.map((patch) => ({
		ring: altered ? patch.inset : patch.loop,
		holes: patch.holes ?? [],
		facing: readFacing(patch.normal)
	}));
}

function readBraces(ring: readonly Vec3[]): Segment[] {
	const [first, second, third, fourth] = ring;
	const forward = pairKey(pointKey(first), pointKey(third));
	const reverse = pairKey(pointKey(second), pointKey(fourth));
	if (forward < reverse) return [{ from: first, to: third, role: 'brace' }];
	return [{ from: second, to: fourth, role: 'brace' }];
}

function readDiamond(ring: readonly Vec3[]): Segment[] {
	return ringSegments(
		ring.map((corner, side) => midpoint(corner, ring[(side + 1) % ring.length])),
		'brace'
	);
}

function readBayStations(widthM: number, bayM: number) {
	const pitchM = Math.max(bayM, memberSections.light.widthM);
	const count = Math.ceil(widthM / pitchM);
	if (!Number.isSafeInteger(count) || count > defaults.maxFrameBayStations)
		throw new RangeError('Visible frame bay exceeds the configured station limit');
	return Array.from({ length: count }, (_, index) => (index * pitchM) / widthM);
}

function readWallBays(ring: readonly Vec3[], bayM: number) {
	const [first, second, third, fourth] = ring;
	const firstRise = Math.abs(midpoint(first, second)[2] - midpoint(third, fourth)[2]);
	const secondRise = Math.abs(midpoint(second, third)[2] - midpoint(fourth, first)[2]);
	const [start, end, farEnd, farStart] =
		firstRise >= secondRise ? ring : [second, third, fourth, first];
	const widthM = Math.max(distance(start, end), distance(farStart, farEnd));
	const stations = readBayStations(widthM, bayM);
	return stations.map((left, index) => {
		const right = stations[index + 1] ?? 1;
		return [
			interpolation(start, end, left),
			interpolation(start, end, right),
			interpolation(farStart, farEnd, right),
			interpolation(farStart, farEnd, left)
		];
	});
}

function readPerimeterSegments(
	faces: ReturnType<typeof readFaceRings>,
	type: FrameBarType,
	bayM?: number
): Segment[] {
	return faces.flatMap(({ ring, facing, holes }) => {
		const perimeter = [ring, ...holes].flatMap((loop) => ringSegments(loop));
		if (facing !== 'side') return perimeter;
		const panelCorners = /* Exact arithmetic: rectangular wall panels have four corners. */ 4;
		if (ring.length !== panelCorners || holes.length) return perimeter;
		const bays = bayM === undefined ? [ring] : readWallBays(ring, bayM);
		if (type === 'diagrid') return bays.flatMap(readDiamond);
		const columns = bays.slice(1).map(([from, , , to]): Segment => ({ from, to, role: 'column' }));
		return [...perimeter, ...columns, ...(type === 'braced' ? bays.flatMap(readBraces) : [])];
	});
}

function offsetFromAxis(point: Vec3, axis: Vec3, clearanceM: number): Vec3 {
	const east = point[0] - axis[0];
	const north = point[1] - axis[1];
	const radius = Math.hypot(east, north);
	if (radius === 0) return point;
	return [
		point[0] + (clearanceM * east) / radius,
		point[1] + (clearanceM * north) / radius,
		point[2]
	];
}

function readRimSegments(
	faces: ReturnType<typeof readFaceRings>,
	{ min, max }: NonNullable<ReturnType<typeof bounds>>,
	type: FrameBarType,
	bayM?: number
): Segment[] {
	const axis = midpoint(min, max);
	const base: Vec3 = [axis[0], axis[1], min[2]];
	const top: Vec3 = [axis[0], axis[1], max[2]];
	const roofs = faces.filter(({ facing }) => facing === 'roof');
	const spokes = roofs.flatMap(({ ring }) =>
		bayM === undefined
			? ring
			: ring.flatMap((start, index) => {
					const end = ring[(index + 1) % ring.length];
					return readBayStations(distance(start, end), bayM).map((fraction) =>
						interpolation(start, end, fraction)
					);
				})
	);
	if (type === 'mast') {
		const braces = spokes.map((to): Segment => ({ from: top, to, role: 'brace' }));
		return [{ from: base, to: top, role: 'column' }, ...braces];
	}
	const roofRims = roofs.flatMap(({ ring, holes }) =>
		[ring, ...holes].flatMap((loop) => ringSegments(loop))
	);
	const fan = spokes.map((to): Segment => ({ from: base, to, role: 'brace' }));
	return [...roofRims, ...fan];
}

function readSegments({ type, body, bayM, offsetM }: FrameBarPart): Segment[] {
	const faces = readFaceRings(body);
	const radial = type === 'mast' || type === 'fanned-truss';
	const clearanceM = offsetM ?? (type === 'exoskeleton' ? memberSections.heavy.widthM : 0);
	if (!clearanceM && !radial) return readPerimeterSegments(faces, type, bayM);
	const extent = required(bounds(faces.flatMap(({ ring }) => ring)), 'frame body extent');
	const axis = midpoint(extent.min, extent.max);
	const moveRing = (ring: readonly Vec3[]) =>
		ring.map((point) => offsetFromAxis(point, axis, clearanceM));
	const fitted = clearanceM
		? faces.map(({ ring, holes, facing }) => ({
				ring: moveRing(ring),
				holes: holes.map(moveRing),
				facing
			}))
		: faces;
	return radial
		? readRimSegments(fitted, extent, type, bayM)
		: readPerimeterSegments(fitted, type, bayM);
}

/** Starts one ordered traversal of visible frame targets. The returned reader reserves segments
 * only after a target fits. A RangeError leaves the earlier reservations intact. Quantized
 * undirected segments belong to the bearing frame first, then to the first successful target. */
export function createFrameBarReader(bearingFrame?: MemberGraph) {
	const seen = new Set<string>();
	if (bearingFrame) {
		const positions = new Map(
			bearingFrame.joints.map(({ id, position }) => [id, pointKey(position)])
		);
		for (const { from, to } of bearingFrame.members)
			seen.add(
				pairKey(
					required(positions.get(from), 'bearing start'),
					required(positions.get(to), 'bearing end')
				)
			);
	}
	return (part: FrameBarPart): readonly FrameBar[] => {
		const segments = readSegments(part).map((segment) => {
			const from = pointKey(segment.from);
			const to = pointKey(segment.to);
			return { segment, segmentKey: from === to ? undefined : pairKey(from, to) };
		});
		return segments.flatMap(({ segment, segmentKey }, segmentIndex) => {
			if (segmentKey === undefined || seen.has(segmentKey)) return [];
			seen.add(segmentKey);
			return [
				{
					id: encodeKey([part.id, part.body.id, segmentIndex]),
					from: [...segment.from],
					to: [...segment.to],
					role: segment.role
				}
			];
		});
	};
}

/** Generates detached visible additions in part and body traversal order. Collapsed or occupied
 * segments are omitted. A target beyond the station or endpoint limits throws RangeError. */
export function readFrameBars(
	parts: readonly FrameBarPart[],
	bearingFrame?: MemberGraph
): readonly FrameBar[] {
	return parts.flatMap(createFrameBarReader(bearingFrame));
}

/** Reads the drawn segments of the resolved load-bearing graph. */
export function readStructureBars(graph: MemberGraph): readonly FrameBar[] {
	const positions = new Map(graph.joints.map(({ id, position }) => [id, position]));
	return graph.members.flatMap<FrameBar>(({ id, from, to, role }) => {
		const start = required(positions.get(from), 'bearing start');
		const end = required(positions.get(to), 'bearing end');
		if (pointKey(start) === pointKey(end)) return [];
		return [
			{
				id,
				from: [...start],
				to: [...end],
				role: role === 'column' || role === 'beam' ? role : 'brace'
			}
		];
	});
}
