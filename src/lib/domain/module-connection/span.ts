import { defaults } from '../../../config/module-connection';
import {
	crossProduct,
	displacement,
	dotProduct,
	length,
	readLoopAreaVector,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import type { ModulePort, PortRef, SinkSolid } from '../module-body';
import { hasPortOpening } from './opening';
import type { PortPair } from './types';

export const spanModes = ['deck', 'tube', 'stair'] as const;

/** Straight circulation link fitted between two addressed apertures. */
export type SpanParameters = Readonly<{
	mode: (typeof spanModes)[number];
	ends: readonly [PortRef, PortRef];
	maxSpanM?: number;
	/** Clear walkway width and headroom at the thresholds, in meters. */
	widthM?: number;
	clearanceM?: number;
}>;

/** Vertical load member from an actual seat to a named bearing below. */
export type SupportParameters = Readonly<{ seat: PortRef; bearing: PortRef }>;

const up: Vec3 = /* Exact arithmetic: world vertical basis. */ [0, 0, 1];
const zero = /* Exact arithmetic: origin of the vertical offset. */ 0;
const epsilon = defaults.spanHeightToleranceM;
const half = /* Exact arithmetic: half width. */ 0.5;
type SpanClearance = Pick<SpanParameters, 'widthM' | 'clearanceM'>;

/** Inspector range for the maximum port-to-port reach in metres. */
export const spanReach = Object.freeze({
	min: defaults.spanMinM,
	max: defaults.spanMaxM,
	default: defaults.spanMaxM,
	step: defaults.spanStepM
});

/** Fits a projected point along a horizontal axis onto an actual port plane. */
export function readSpanEnd(point: Vec3, along: Vec3, { frame }: ModulePort): Vec3 {
	const run =
		dotProduct(displacement(point, frame.origin), frame.normal) / dotProduct(along, frame.normal);
	return sum(point, scaled(along, run));
}

/** Reads the floor threshold below the centre of one aperture. */
export function readSpanThreshold(port: ModulePort): Vec3 {
	const [x, y, z] = port.frame.origin;
	return [x, y, z - defaults.spanLandingLiftM];
}

/** Outward face loops of a straight convex loft with corresponding, ordered end vertices. */
export function readSpanLoft(from: readonly Vec3[], to: readonly Vec3[]) {
	const inward = dotProduct(readLoopAreaVector(from), displacement(from[0], to[0])) > 0;
	const a = inward ? from.toReversed() : from;
	const b = inward ? to.toReversed() : to;
	return [
		a,
		b.toReversed(),
		...a.map((point, i) => {
			const next = (i + 1) % a.length;
			return [point, b[i], b[next], a[next]];
		})
	];
}

/** Positive overlap of convex world-space solids, allowing face and edge contact. */
export function hasSpanOverlap(a: SinkSolid['facesM'], b: SinkSolid['facesM']) {
	const points = [a.flat(), b.flat()];
	const normals = [...a, ...b].map(readLoopAreaVector);
	const edges = (faces: SinkSolid['facesM']) =>
		faces.flatMap((face) =>
			face.map((point, i) => displacement(point, face[(i + 1) % face.length]))
		);
	const edgesB = edges(b);
	const axes = [
		...normals,
		...edges(a).flatMap((one) => edgesB.map((two) => crossProduct(one, two)))
	];
	return axes.every((axis) => {
		if (length(axis) <= epsilon ** 2) return true;
		const [first, second] = points.map((vertices) =>
			vertices.map((point) => dotProduct(point, axis))
		);
		return (
			Math.min(Math.max(...first), Math.max(...second)) -
				Math.max(Math.min(...first), Math.min(...second)) >
			epsilon * length(axis)
		);
	});
}

/** Tests a world-space ring against a port plane and its local aperture. */
export function hasSpanPortFit(port: ModulePort, ring: readonly Vec3[]) {
	return (
		ring.every(
			(point) =>
				Math.abs(dotProduct(displacement(port.frame.origin, point), port.frame.normal)) <= epsilon
		) && hasPortOpening(port, ring, epsilon)
	);
}

function readSpanSection(mode: SpanParameters['mode'], dimensions: SpanClearance) {
	const walkwayWidthM = dimensions.widthM ?? defaults.gangwayWidthM;
	const headroomM = dimensions.clearanceM ?? defaults.spanHeadroomM;
	const width =
		mode === 'tube' ? Math.max(defaults.spanTubeRadiusM / half, walkwayWidthM) : walkwayWidthM;
	const bottom =
		mode === 'tube'
			? Math.min(
					-defaults.gangwayDeckThicknessM,
					defaults.spanTubeCenterM - defaults.spanTubeRadiusM
				)
			: -defaults.gangwayDeckThicknessM;
	const top =
		mode === 'tube'
			? Math.max(headroomM, defaults.spanTubeCenterM + defaults.spanTubeRadiusM)
			: headroomM;
	return { width, bottom, top, walkwayWidthM, headroomM };
}

/** Fits the shared plan reach and alignment for spans. */
export function readSpanAxis(ports: PortPair, maxSpanM: number) {
	const [a, b] = ports;
	if (
		a.owner === b.owner ||
		ports.some(({ role, frame }) => role.facing !== 'side' || Math.abs(frame.normal[2]) > epsilon)
	)
		return 'Span needs two upright side ports on different bodies';
	const [dx, dy] = displacement(a.frame.origin, b.frame.origin);
	const run = Math.hypot(dx, dy);
	if (
		!Number.isFinite(maxSpanM) ||
		maxSpanM < spanReach.min ||
		maxSpanM > spanReach.max ||
		run < spanReach.min ||
		run > maxSpanM
	)
		return 'Span outside reach';
	const along: Vec3 = [dx / run, dy / run, zero];
	if (
		dotProduct(along, a.frame.normal) < defaults.facingMinCosine ||
		-dotProduct(along, b.frame.normal) < defaults.facingMinCosine
	)
		return 'Span ports do not face';
	return { along, run };
}

function checkSpanSection(walkwayWidthM: number, headroomM: number) {
	return (
		Number.isFinite(walkwayWidthM) &&
		Number.isFinite(headroomM) &&
		walkwayWidthM > 0 &&
		headroomM >= 0
	);
}

function hasSpanRise(mode: SpanParameters['mode'], rise: number, run: number) {
	return mode === 'stair'
		? rise > epsilon && rise / run <= defaults.spanStairMaxSlope
		: rise <= epsilon;
}

/** Fits the world-space circulation envelope and lands the thresholds on both apertures. */
export function fitBodySpan(
	ports: PortPair,
	mode: SpanParameters['mode'],
	maxSpanM: number = spanReach.default,
	dimensions: SpanClearance = {}
) {
	if (!spanModes.includes(mode)) return 'Unknown span mode';
	const axis = readSpanAxis(ports, maxSpanM);
	if (typeof axis === 'string') return axis;
	const [a, b] = ports;
	const { along, run } = axis;
	const contacts = [readSpanThreshold(a), readSpanThreshold(b)] as const;
	const rise = Math.abs(contacts[1][2] - contacts[0][2]);
	if (!hasSpanRise(mode, rise, run))
		return mode === 'stair' ? 'Stair rise outside limits' : 'Span needs level thresholds';
	const side = crossProduct(up, along);
	const { width, bottom, top, ...stock } = readSpanSection(mode, dimensions);
	if (!checkSpanSection(stock.walkwayWidthM, stock.headroomM))
		return 'Span needs positive width and nonnegative headroom';
	const rings = ports.map((port, i) =>
		[bottom, top].flatMap((height, edge) =>
			(edge ? [half, -half] : [-half, half]).map((offset) =>
				readSpanEnd(
					sum(contacts[i], sum(scaled(side, width * offset), scaled(up, height))),
					along,
					port
				)
			)
		)
	);
	const [from, to] = rings;
	if (ports.some((port, i) => !hasSpanPortFit(port, rings[i])))
		return 'Span misses aperture or headroom';
	if (from.some((point, i) => dotProduct(displacement(point, to[i]), along) < spanReach.min))
		return 'Span ends cross or collapse';
	return { contacts, along, side, run, ...stock, clearance: readSpanLoft(from, to) };
}

/** Resolved span stock dimensions used to publish geometry and its bearing load case. */
export const spanStock = Object.freeze({
	widthM: defaults.gangwayWidthM,
	deckThicknessM: defaults.gangwayDeckThicknessM,
	tubeRadiusM: defaults.spanTubeRadiusM,
	tubeWallM: defaults.spanTubeWallM,
	tubeCenterM: defaults.spanTubeCenterM,
	tubeDeckThicknessM: defaults.spanTubeDeckThicknessM,
	tubeSides: defaults.spanTubeSides,
	headroomM: defaults.spanHeadroomM,
	landingLiftM: defaults.spanLandingLiftM,
	supportWidthM: defaults.spanSupportWidthM,
	supportInsetRatio: defaults.spanSupportInsetRatio,
	supportMaxRatio: defaults.spanSupportMaxRatio,
	supportLoadKN: defaults.spanSupportLoadKN,
	toleranceM: epsilon
});
