import { defaults } from '../../../config/valley-evolution';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { ChannelState } from '../../domain/channel-migration';
import type { Reach, ReachStation, Valley } from '../../domain/valley';
import type { Frame } from './window';

function stationDistances(xy: ArrayLike<number>) {
	const distances = new Float64Array(xy.length / 2);
	for (let i = 1; i < distances.length; i++) {
		const dx = xy[2 * i] - xy[2 * i - 2];
		const dy = xy[2 * i + 1] - xy[2 * i - 1];
		distances[i] = distances[i - 1] + Math.sqrt(dx * dx + dy * dy);
	}
	const total = distances[distances.length - 1];
	return distances.map((distance) => distance / total);
}

function blend(a: number, b: number, share: number) {
	return a + (b - a) * share;
}

function readSpan(distances: Float64Array, fraction: number) {
	let lower = 0;
	let upper = distances.length - 1;
	while (lower + 1 < upper) {
		const center = (lower + upper) >>> 1;
		if (distances[center] <= fraction) lower = center;
		else upper = center;
	}
	const share = (fraction - distances[lower]) / (distances[upper] - distances[lower]);
	return { lower, upper, share };
}

function stationKey([x, y]: Vec2) {
	return `${x}/${y}`;
}

function selection(course: readonly number[], frame: Frame) {
	const { window, toLocal } = frame;
	let first = course.length;
	let last = -1;
	for (let i = 0; i < course.length; i += 2) {
		const [x, y] = toLocal(course[i], course[i + 1]);
		if (
			Math.abs(x) > window.length / 2 + defaults.reachPaddingM ||
			Math.abs(y) > window.width / 2 + defaults.reachPaddingM
		)
			continue;
		first = Math.min(first, i);
		last = i;
	}
	if (first >= last) throw new RangeError('reach-too-short');
	return { first, last };
}

export function createSource(valley: Valley, frame: Frame) {
	const course = valley.course.xy;
	const { first, last } = selection(course, frame);
	const xy = course.slice(
		first,
		last + /* Exact arithmetic: include the final packed XY point. */ 2
	);
	const fractions = stationDistances(xy);
	const trunk = new Map<string, ReachStation>();
	for (const reach of valley.reaches) {
		if (reach.trunk)
			for (const station of reach.stations) trunk.set(stationKey(station.xy), station);
	}
	const source = Array.from(fractions, (_, i) => {
		const position: Vec2 = [xy[2 * i], xy[2 * i + 1]];
		const station = trunk.get(stationKey(position));
		if (!station) throw new RangeError('reach-crosses-lake');
		return station;
	});
	const indices = new Map(source.map(({ xy }, i) => [stationKey(xy), i]));
	const elevation = (fraction: number) => {
		const { lower, upper, share } = readSpan(fractions, fraction);
		const a = source[lower];
		const b = source[upper];
		return {
			water: blend(a.water, b.water, share),
			depth: blend(a.depth, b.depth, share),
			width: blend(a.width, b.width, share),
			discharge: blend(a.discharge, b.discharge, share)
		};
	};
	return { xy, source, fractions, indices, elevation, first, last };
}

export type Source = ReturnType<typeof createSource>;

export function createReaches(valley: Valley, source: Source, { xy, curvature }: ChannelState) {
	const fractions = stationDistances(xy);
	const readStation = (fraction: number): ReachStation => {
		const { lower, upper, share } = readSpan(fractions, fraction);
		return {
			xy: [
				blend(xy[2 * lower], xy[2 * upper], share),
				blend(xy[2 * lower + 1], xy[2 * upper + 1], share)
			],
			...source.elevation(fraction)
		};
	};
	const stations = Array.from(fractions, readStation);
	// Keep the exact surveyed connector positions on both pinned ends.
	stations[0] = source.source[0];
	stations[stations.length - 1] = required(source.source.at(-1), 'source downstream station');
	const movedStation = (i: number) => {
		if (i === 0) return stations[0];
		if (i === source.source.length - 1) return stations[stations.length - 1];
		return readStation(source.fractions[i]);
	};
	const immutable = (station: ReachStation): ReachStation =>
		Object.freeze({ ...station, xy: Object.freeze(station.xy) });
	const reconnect = (reach: Reach): Reach => {
		const points = reach.stations;
		if (!reach.trunk) {
			const end = points[points.length - 1];
			const index = source.indices.get(stationKey(end.xy));
			if (index === undefined) return reach;
			return Object.freeze({
				...reach,
				stations: Object.freeze([
					...points.slice(0, -1),
					immutable({ ...end, xy: movedStation(index).xy })
				])
			});
		}
		const first = points.findIndex(({ xy }) => source.indices.has(stationKey(xy)));
		if (first < 0) return reach;
		let last = first;
		while (last + 1 < points.length && source.indices.has(stationKey(points[last + 1].xy))) last++;
		const start = required(source.indices.get(stationKey(points[first].xy)), 'mapped trunk start');
		const end = required(source.indices.get(stationKey(points[last].xy)), 'mapped trunk end');
		const affected = [movedStation(start)];
		for (let i = 1; i < fractions.length - 1; i++) {
			if (fractions[i] > source.fractions[start] && fractions[i] < source.fractions[end])
				affected.push(stations[i]);
		}
		if (end > start) affected.push(movedStation(end));
		return Object.freeze({
			...reach,
			stations: Object.freeze([
				...points.slice(0, first),
				...affected.map(immutable),
				...points.slice(last + 1)
			])
		});
	};
	const reaches = Object.freeze(valley.reaches.map(reconnect));
	const course = Object.freeze({
		...valley.course,
		xy: Object.freeze([
			...valley.course.xy.slice(0, source.first),
			...stations.flatMap(({ xy }) => xy),
			...valley.course.xy.slice(
				source.last + /* Exact arithmetic: skip past the replaced XY pair. */ 2
			)
		])
	});
	return { stations, curvature, reaches, course };
}

export type EvolvedCourse = ReturnType<typeof createReaches>;

export function readNearest(stations: readonly ReachStation[], x: number, y: number) {
	let index = 0;
	let share = 0;
	let side = 0;
	let distanceSquared = Infinity;
	for (let i = 1; i < stations.length; i++) {
		const [ax, ay] = stations[i - 1].xy;
		const [bx, by] = stations[i].xy;
		const dx = bx - ax;
		const dy = by - ay;
		const px = x - ax;
		const py = y - ay;
		const lengthSquared = dx * dx + dy * dy;
		if (lengthSquared === 0) continue;
		const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared));
		const sx = px - t * dx;
		const sy = py - t * dy;
		const squared = sx * sx + sy * sy;
		if (squared >= distanceSquared) continue;
		index = i - 1;
		share = t;
		distanceSquared = squared;
		side = Math.sign(dx * py - dy * px);
	}
	const a = stations[index];
	const b = stations[index + 1];
	return {
		index,
		share,
		side,
		distance: Math.sqrt(distanceSquared),
		// At a pinned cap the canal continues as the original river.
		atEnd: (index === 0 && share === 0) || (index === stations.length - 2 && share === 1),
		water: blend(a.water, b.water, share),
		depth: blend(a.depth, b.depth, share),
		width: blend(a.width, b.width, share)
	};
}
