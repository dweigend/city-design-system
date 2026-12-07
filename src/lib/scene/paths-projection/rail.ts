import { interpolation, isFiniteVector, type Vec2, type Vec3 } from '../../core/geometry';
import { mesh, type Mesh, type MeshShape } from '../../core/mesh';
import {
	createRailPierObject,
	createStationPlatformObject,
	railDeckThicknessM,
	railGuidewayWidthM,
	type TransitLine
} from '../../domain/transit-line';
import { defaults } from '../../../config/paths-projection';
import { appendParts, assembly, local, trace, up } from './assembly';
import { clip, onFootprint } from './clip';
import { pathSurfaces, railSurfaces } from './surfaces';
import type { PathsFrame } from './types';

type RailSpan = { start: Vec3; end: Vec3; lengthM: number };

function projectPoint(frame: PathsFrame, point: Vec3): Vec3 {
	if (!isFiniteVector(point, 3)) throw new RangeError('Expected finite rail coordinates');
	const projected = local(frame, point);
	if (!isFiniteVector(projected, 3))
		throw new RangeError('Expected finite projected rail coordinates');
	return projected;
}

function readSpans(points: readonly Vec3[]): RailSpan[] {
	if (points.length < 2) throw new RangeError('Expected two or more rail samples');
	return points.slice(1).map((end, i) => {
		const start = points[i];
		const lengthM = Math.hypot(end[0] - start[0], end[1] - start[1]);
		if (!Number.isFinite(lengthM) || lengthM === 0)
			throw new RangeError('Invalid projected rail span');
		return { start, end, lengthM };
	});
}

function clippedRuns(spans: readonly RailSpan[], footprint: PathsFrame['footprint']) {
	const runs: Vec3[][] = [];
	let current: Vec3[] | undefined;
	for (const { start, end } of spans) {
		const startsInside = onFootprint(start, footprint);
		const endsInside = onFootprint(end, footprint);
		const visible = startsInside && endsInside ? [start, end] : clip(start, end, footprint);
		if (!visible) {
			current = undefined;
			continue;
		}
		if (current && startsInside) current.push(visible[1]);
		else {
			current = visible;
			runs.push(current);
		}
	}
	return runs;
}

// Exact arithmetic: the ribbon vertex order starts with the two top corners of each four-corner rim.
function traceTracks(stroke: number[], { positions }: MeshShape) {
	const offsetRatio = defaults.trackSpacingM / railGuidewayWidthM;
	const rimStride = /* Exact arithmetic: four XYZ vertices per ribbon rim. */ 4 * 3;
	for (const side of /* Exact arithmetic: paired tracks straddle the centerline. */ [-1, 1]) {
		const points: Vec3[] = [];
		const fraction = (1 - side * offsetRatio) / 2;
		for (let i = 0; i < positions.length; i += rimStride) {
			const j = i + /* Exact arithmetic: three components per vertex. */ 3;
			const left: Vec3 = [positions[i], positions[i + 1], positions[i + 2]];
			const right: Vec3 = [positions[j], positions[j + 1], positions[j + 2]];
			points.push(interpolation(left, right, fraction));
		}
		trace(stroke, points, defaults.lineLiftM * 2);
	}
}

function drawRun(
	points: readonly Vec3[],
	rail: { body: Mesh; stroke: number[] },
	trackStroke: number[]
) {
	const deck = mesh();
	deck.ribbon(points, railGuidewayWidthM, railDeckThicknessM);
	const shape = deck.shape();
	if (!shape) return;
	rail.body.append(shape);
	trace(rail.stroke, points, defaults.lineLiftM);
	traceTracks(trackStroke, shape);
}

function stationDirection(spans: readonly RailSpan[], stationM: number): Vec2 {
	let chainage = 0;
	const { start, end } =
		spans.find(({ lengthM }) => {
			chainage += lengthM;
			return stationM < chainage;
		}) ?? spans[spans.length - 1];
	return [end[0] - start[0], end[1] - start[1]];
}

export function guideway(line: TransitLine | undefined, frame: PathsFrame) {
	const drawing = assembly('transit', frame);
	const rail = drawing.layer('rail-guideway', pathSurfaces.rail);
	const track = drawing.layer('rail-tracks', pathSurfaces.track);
	const piers = drawing.layer('rail-piers', railSurfaces.bearing);
	const stations = drawing.layer('rail-stations', railSurfaces.platform);
	if (!line) return { ...drawing.complete(), landmarks: [] };
	const spans = readSpans(line.points.map((point) => projectPoint(frame, point)));
	const bearings = line.piers.map(({ top, base }) => ({
		top: projectPoint(frame, top),
		base: projectPoint(frame, base)
	}));
	const platforms = line.stations.map(({ id, position, stationM }) => {
		if (!Number.isFinite(stationM)) throw new RangeError('Expected finite rail station chainage');
		return { id, position: projectPoint(frame, position), stationM };
	});
	const runs = clippedRuns(spans, frame.footprint);
	if (!runs.length) return { ...drawing.complete(), landmarks: [] };
	for (const run of runs) drawRun(run, rail, track.stroke);
	for (const { top, base } of bearings) {
		if (!onFootprint(top, frame.footprint) || !onFootprint(base, frame.footprint)) continue;
		appendParts(createRailPierObject('pier', base, top), { bearing: piers.body });
	}
	const visiblePlatforms = platforms.filter(({ position }) =>
		onFootprint(position, frame.footprint)
	);
	for (const { position, stationM } of visiblePlatforms) {
		const object = createStationPlatformObject(
			'station',
			position,
			stationDirection(spans, stationM)
		);
		appendParts(object, { platform: stations.body, bearing: piers.body });
	}
	return {
		...drawing.complete(platforms.map(({ id, position }) => ({ name: id, position, normal: up }))),
		landmarks: [
			...runs.flatMap((run) => [run[0], run[run.length - 1]]),
			...visiblePlatforms.map(({ position }) => position)
		]
	};
}
