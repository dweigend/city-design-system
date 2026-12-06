import { millimetersPerMeter } from '../../core/polyline';
import type { ChannelStep } from '../../domain/channel-migration';
import { SweepRecorder, type SweepEvent } from '../../domain/sweep-record';
import { readNearest, type Source } from './course';
import type { EvolutionGrid } from './window';

const crossingPaddingCells = /* Exact arithmetic: cover the maximum step on two cells. */ 2;

function stamp(
	distances: Float64Array,
	xy: Int32Array,
	layout: EvolutionGrid,
	halfWidth: number,
	padding: number,
	touched: Uint32Array,
	occupied: Uint32Array
) {
	const { cell, columns, rows } = layout.grid;
	const radius = (halfWidth + padding) / cell;
	const radiusSquared = radius * radius;
	distances.fill(Infinity);
	let touchedCount = 0;
	let [ax, ay] = layout.coordinates(xy[0] / millimetersPerMeter, xy[1] / millimetersPerMeter);
	for (let i = 2; i < xy.length; i += 2) {
		const [bx, by] = layout.coordinates(
			xy[i] / millimetersPerMeter,
			xy[i + 1] / millimetersPerMeter
		);
		const dx = bx - ax;
		const dy = by - ay;
		const inverse = 1 / (dx * dx + dy * dy);
		const left = Math.max(0, Math.ceil(Math.min(ax, bx) - radius));
		const right = Math.min(columns - 1, Math.floor(Math.max(ax, bx) + radius));
		const bottom = Math.max(0, Math.ceil(Math.min(ay, by) - radius));
		const top = Math.min(rows - 1, Math.floor(Math.max(ay, by) + radius));
		for (let row = bottom; row <= top; row++) {
			const py = row - ay;
			for (let column = left; column <= right; column++) {
				const px = column - ax;
				const t = Math.max(0, Math.min(1, (px * dx + py * dy) * inverse));
				const sx = px - dx * t;
				const sy = py - dy * t;
				const squared = sx * sx + sy * sy;
				const index = row * columns + column;
				if (squared < distances[index] && squared <= radiusSquared) {
					if (distances[index] === Infinity) touched[touchedCount++] = index;
					distances[index] = squared;
				}
			}
		}
		ax = bx;
		ay = by;
	}
	let occupiedCount = 0;
	for (let i = 0; i < touchedCount; i++) {
		const index = touched[i];
		const distance = Math.sqrt(distances[index]) * cell - halfWidth;
		distances[index] = distance;
		if (distance <= 0) occupied[occupiedCount++] = index;
	}
	return occupied.subarray(
		/* Exact arithmetic: the active prefix begins at index zero. */ 0,
		occupiedCount
	);
}

function eventCells(
	step: ChannelStep,
	before: Float64Array,
	after: Float64Array,
	layout: EvolutionGrid,
	width: number
) {
	const events = new Map<number, SweepEvent>();
	for (const { id, ringMm } of step.cutoffs) {
		const ordinal = Number(id.slice('cutoff/'.length));
		const loop = new Float64Array(after.length);
		stamp(
			loop,
			ringMm.subarray(/* Exact arithmetic: use the open packed ring. */ 0, ringMm.length - 2),
			layout,
			width / 2,
			/* Exact arithmetic: event membership has no crossing margin. */ 0,
			new Uint32Array(after.length),
			new Uint32Array(after.length)
		);
		const stations = Array.from({ length: ringMm.length / 2 - 1 }, (_, index) => ({
			xy: [
				ringMm[2 * index] / millimetersPerMeter,
				ringMm[2 * index + 1] / millimetersPerMeter
			] as const,
			water: /* Exact arithmetic: no hydraulic value in ring station lookup. */ 0,
			depth: /* Exact arithmetic: no hydraulic value in ring station lookup. */ 0,
			width,
			discharge: /* Exact arithmetic: no hydraulic value in ring station lookup. */ 0
		}));
		const lengths = /* Exact arithmetic: arc length starts at zero. */ [0];
		for (let i = 1; i < stations.length; i++) {
			const dx = stations[i].xy[0] - stations[i - 1].xy[0];
			const dy = stations[i].xy[1] - stations[i - 1].xy[1];
			lengths.push(lengths[i - 1] + Math.sqrt(dx * dx + dy * dy));
		}
		const total = lengths[lengths.length - 1];
		for (let index = 0; index < loop.length; index++) {
			if (events.has(index) || loop[index] > 0 || before[index] > 0 || after[index] <= 0) continue;
			const point = layout.position(
				index % layout.grid.columns,
				Math.floor(index / layout.grid.columns)
			);
			const { index: edge, share } = readNearest(stations, ...point);
			const fraction = (lengths[edge] + share * (lengths[edge + 1] - lengths[edge])) / total;
			events.set(index, { ordinal, share: 1 - Math.abs(2 * fraction - 1) });
		}
	}
	return events;
}

export function createSweep(source: Source, layout: EvolutionGrid, width: number) {
	const { rows, columns, cell } = layout.grid;
	const size = rows * columns;
	const cuts = new Float64Array(size);
	const water = new Float64Array(size).fill(NaN);
	// A reference level matters only once the band has occupied the cell.
	function prepareCuts(cells: Uint32Array) {
		for (const i of cells) {
			if (!Number.isNaN(water[i])) continue;
			const point = layout.position(i % columns, Math.floor(i / columns));
			const { water: level, depth } = readNearest(source.source, ...point);
			water[i] = level;
			cuts[i] = level - depth;
		}
	}
	const recorder = SweepRecorder.create(layout.grid);
	const after = new Float64Array(size);
	const before = new Float64Array(size);
	const touched = new Uint32Array(size);
	const occupied = new Uint32Array(size);
	const pad = crossingPaddingCells * cell;
	return {
		addStep(this: void, step: ChannelStep) {
			const active = stamp(after, step.nodesMm, layout, width / 2, pad, touched, occupied);
			prepareCuts(active);
			if (step.cutoffs.length === 0) {
				recorder.addStep({ year: step.year, distances: after, cuts, occupied: active });
				return;
			}
			prepareCuts(stamp(before, step.beforeCutMm, layout, width / 2, pad, touched, occupied));
			const events = eventCells(step, before, after, layout, width);
			recorder.addStep({ year: step.year, distances: after, cuts, events, beforeEvent: before });
		},
		read: recorder.read,
		hasSwept: recorder.hasSwept,
		water,
		cuts
	};
}
