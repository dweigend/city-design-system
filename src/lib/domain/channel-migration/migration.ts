import { defaults } from '../../../config/channel-migration';
import {
	createUniformPolyline,
	millimetersPerMeter,
	readPolylineBend,
	encodeMillimeters
} from '../../core/polyline';
import { cutCrossings } from './topology';
import { resolveStepPosition } from './step-position';

export const channelMigrationRateMPerYear = defaults.migrationRateMPerYear;

export type Migration = Readonly<{
	width: number;
	rate: number;
	spacing: number;
	readResistance?: (x: number, y: number, year: number) => number;
}>;

export function uniformMm(xy: ArrayLike<number>, spacing: number) {
	return Int32Array.from(createUniformPolyline(xy, spacing), encodeMillimeters);
}

function taper(index: number, length: number, spacing: number, width: number) {
	const nearEnd =
		Math.min(index, length - /* Exact arithmetic: packed XY endpoint. */ 2 - index) / 2;
	return Math.min(1, (nearEnd * spacing) / (width * defaults.endTaperWidths));
}

export function advance(
	nodesMm: Int32Array,
	migration: Migration,
	year: number,
	stepYears: number
) {
	const { width, rate, spacing, readResistance } = migration;
	const next = nodesMm.slice();
	const a = spacing / (defaults.memoryWidths * width);
	const maximumTravel = defaults.maxStepShare * spacing;
	const maximumTravelMm = maximumTravel * millimetersPerMeter;
	let memory = 0;
	for (let i = 2; i < nodesMm.length - 2; i += 2) {
		const { nx, ny, curvature } = readPolylineBend(nodesMm, i);
		const nominal = rate * width * curvature * millimetersPerMeter;
		memory = (memory + a * nominal) / (1 + a);
		const drift = defaults.localGain * nominal - defaults.lagGain * memory;
		const x = nodesMm[i] / millimetersPerMeter;
		const y = nodesMm[i + 1] / millimetersPerMeter;
		if (drift === 0) continue;
		const outer = (Math.sign(drift) * width) / 2;
		const resistance = readResistance?.(x + nx * outer, y + ny * outer, year) ?? 1;
		if (!(resistance >= 0 && resistance <= 1)) throw new RangeError('invalid-resistance');
		const travel = drift * resistance * taper(i, nodesMm.length, spacing, width) * stepYears;
		if (!(Math.abs(travel) <= maximumTravel)) throw new RangeError('unstable-step');
		next[i] = encodeMillimeters(x + nx * travel);
		next[i + 1] = encodeMillimeters(y + ny * travel);
		const dx = next[i] - nodesMm[i];
		const dy = next[i + 1] - nodesMm[i + 1];
		if (dx * dx + dy * dy > maximumTravelMm * maximumTravelMm)
			throw new RangeError('unstable-step');
	}
	return next;
}

export type Neck = Readonly<{ ringMm: Int32Array; neck: readonly [number, number] }>;

function sumDistances(nodes: Int32Array) {
	const stations = new Float64Array(nodes.length / 2);
	for (let i = 1; i < stations.length; i++) {
		const dx = nodes[2 * i] - nodes[2 * i - 2];
		const dy = nodes[2 * i + 1] - nodes[2 * i - 1];
		stations[i] = stations[i - 1] + Math.sqrt(dx * dx + dy * dy);
	}
	return stations;
}

function neckPartner(
	nodes: Int32Array,
	stations: Float64Array,
	i: number,
	threshold: number,
	minimumLoopMm: number
) {
	const x = nodes[2 * i];
	const y = nodes[2 * i + 1];
	const thresholdSquared = threshold * threshold;
	for (let j = stations.length - 1; j > i + 1; j--) {
		if (stations[j] - stations[i] < minimumLoopMm) break;
		const dx = nodes[2 * j] - x;
		const dy = nodes[2 * j + 1] - y;
		if (
			Math.abs(dx) <= threshold &&
			Math.abs(dy) <= threshold &&
			dx * dx + dy * dy <= thresholdSquared
		)
			return j;
	}
	return -1;
}

function readNeck(nodes: Int32Array, i: number, j: number): Neck {
	const ring = nodes.slice(2 * i, 2 * (j + 1));
	const ringMm = new Int32Array(ring.length + /* Exact arithmetic: repeat the first XY pair. */ 2);
	ringMm.set(ring);
	ringMm.set([nodes[2 * i], nodes[2 * i + 1]], ring.length);
	return Object.freeze({ ringMm, neck: Object.freeze([i, j] as const) });
}

export function cutNecks(nodesMm: Int32Array, { width, spacing }: Migration) {
	const threshold = encodeMillimeters(width * defaults.cutoffWidthRatio);
	const minimumLoopMm = width * defaults.minimumLoopWidths * millimetersPerMeter;
	const stations = sumDistances(nodesMm);
	const necks: Neck[] = [];
	const kept: number[] = [];
	for (let i = 0; i < stations.length; i++) {
		const x = nodesMm[2 * i];
		const y = nodesMm[2 * i + 1];
		kept.push(x, y);
		const j = neckPartner(nodesMm, stations, i, threshold, minimumLoopMm);
		if (j < 0) continue;
		necks.push(readNeck(nodesMm, i, j));
		const endX = nodesMm[2 * j];
		const endY = nodesMm[2 * j + 1];
		if (x !== endX || y !== endY) kept.push(endX, endY);
		i = j;
	}
	if (!necks.length) return { nodesMm, necks };
	if (kept.length / 2 < defaults.minimumReachNodes) throw new RangeError('reach-collapsed');
	const shortened = uniformMm(
		kept.map((mm) => mm / millimetersPerMeter),
		spacing
	);
	if (shortened.length / 2 < defaults.minimumReachNodes) throw new RangeError('reach-collapsed');
	return { nodesMm: shortened, necks };
}

export function cutChannel(beforeCutMm: Int32Array, migration: Migration) {
	const crossings = cutCrossings(beforeCutMm);
	const necks = cutNecks(crossings.nodesMm, migration);
	const remainder = necks.necks.length ? cutCrossings(necks.nodesMm) : necks;
	if (remainder.nodesMm.length / 2 < defaults.minimumReachNodes)
		throw new RangeError('reach-collapsed');
	return {
		nodesMm: remainder.nodesMm,
		necks: [...crossings.necks, ...necks.necks, ...remainder.necks]
	};
}

export function validateOptions(
	width: number,
	depth: number,
	spacing: number,
	rate: number,
	startYear: number,
	endYear: number,
	stepYears: number,
	keyIntervalYears: number
) {
	const keySteps = resolveStepPosition(
		keyIntervalYears,
		/* Exact arithmetic: a duration is measured from zero. */ 0,
		stepYears
	);
	const count = resolveStepPosition(endYear, startYear, stepYears);
	if (
		!Number.isFinite(startYear) ||
		![keySteps, count].every((n) => Number.isSafeInteger(n) && n > 0)
	)
		throw new RangeError('invalid-years');
	if (
		![width, depth, spacing, stepYears].every((value) => Number.isFinite(value) && value > 0) ||
		!Number.isFinite(rate) ||
		rate < 0
	)
		throw new RangeError('invalid-migration-parameters');
	const widthMm = encodeMillimeters(width);
	if (widthMm <= 0 || !Number.isSafeInteger(2 * widthMm * widthMm))
		throw new RangeError('invalid-migration-parameters');
	return keySteps;
}
