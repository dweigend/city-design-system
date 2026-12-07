import { millimetersPerMeter } from '../../core/polyline';
import type { ChannelStep } from '../../domain/channel-migration';
import { SweepRecorder, type SweepEvent } from '../../domain/sweep-record';
import type { ReachStation } from '../../domain/valley';
import { createCourseStations, type Source } from './course';
import { createCourseReader } from './course-reader';
import type { EvolutionGrid } from './window';
import { readPositiveBank, stamp } from './raster-band';

function eventCells(
	step: ChannelStep,
	before: Float64Array,
	after: Float64Array,
	layout: EvolutionGrid,
	beforeStations: readonly ReachStation[]
) {
	const events = new Map<number, SweepEvent>();
	const readBefore = createCourseReader(beforeStations);
	for (const { id, ringMm } of step.cutoffs) {
		const ordinal = Number(id.slice('cutoff/'.length));
		const loop = new Float64Array(after.length);
		const stations = Array.from({ length: ringMm.length / 2 - 1 }, (_, index) => {
			const xy = [
				ringMm[2 * index] / millimetersPerMeter,
				ringMm[2 * index + 1] / millimetersPerMeter
			] as const;
			return {
				xy,
				...readBefore(...xy),
				discharge: /* Exact arithmetic: ring lookup does not use discharge. */ 0
			};
		});

		stamp(loop, stations, layout, new Uint32Array(after.length));

		const lengths = /* Exact arithmetic: arc length starts at zero. */ [0];
		for (let i = 1; i < stations.length; i++) {
			const dx = stations[i].xy[0] - stations[i - 1].xy[0];
			const dy = stations[i].xy[1] - stations[i - 1].xy[1];
			lengths.push(lengths[i - 1] + Math.sqrt(dx * dx + dy * dy));
		}
		const total = lengths[lengths.length - 1];
		const readNearest = createCourseReader(stations);
		for (let index = 0; index < loop.length; index++) {
			if (events.has(index) || loop[index] > 0 || before[index] >= 0 || after[index] < 0) continue;
			const point = layout.position(
				index % layout.grid.columns,
				Math.floor(index / layout.grid.columns)
			);
			const { index: edge, share } = readNearest(...point);
			const fraction = (lengths[edge] + share * (lengths[edge + 1] - lengths[edge])) / total;
			events.set(index, { ordinal, share: 1 - Math.abs(2 * fraction - 1) });
		}
	}
	return events;
}

type Recorder = ReturnType<typeof SweepRecorder.create>;
type Checkpoint = {
	cuts: Float64Array;
	water: Float64Array;
	recorder: Recorder;
	active: Uint32Array;
	stationary: boolean;
};
type Sweep = Pick<Checkpoint, 'cuts' | 'water'> &
	Pick<Recorder, 'hasSwept' | 'read'> & {
		addStep: (this: void, step: ChannelStep) => void;
		copy: (this: void) => Sweep;
	};

function initialCheckpoint(layout: EvolutionGrid, stationary: boolean): Checkpoint {
	const size = layout.grid.rows * layout.grid.columns;
	return {
		cuts: new Float64Array(size),
		water: new Float64Array(size).fill(NaN),
		recorder: SweepRecorder.create(layout.grid),
		active: new Uint32Array(),
		stationary
	};
}

export function createSweep(
	source: Source,
	layout: EvolutionGrid,
	stationaryAtAnchor: boolean,
	state?: Checkpoint
): Sweep {
	const { rows, columns } = layout.grid;
	const size = rows * columns;
	const {
		cuts,
		water,
		recorder,
		active: prior,
		stationary: initialStationary
	} = state ?? initialCheckpoint(layout, stationaryAtAnchor);
	const readSource = createCourseReader(source.source);
	// A reference level matters only once the band has occupied the cell.
	function prepareCuts(cells: Uint32Array) {
		for (const i of cells) {
			if (!Number.isNaN(water[i])) continue;
			const point = layout.position(i % columns, Math.floor(i / columns));
			const { water: level, depth } = readSource(...point);
			water[i] = level;
			cuts[i] = level - depth;
		}
	}
	const after = new Float64Array(size);
	const before = new Float64Array(size);
	let occupied = new Uint32Array(size);
	let lastBuffer = new Uint32Array(size);
	let last = prior;
	const stations = (xy: Int32Array) =>
		createCourseStations(
			source,
			Float64Array.from(xy, (mm) => mm / millimetersPerMeter)
		).stations;
	let first = state === undefined;
	let stationary = initialStationary;
	return {
		addStep(this: void, step: ChannelStep) {
			const hasCutoff = step.cutoffs.length > 0;
			stationary = stationary && !hasCutoff;
			const points = first || stationary ? source.source : stations(step.nodesMm);
			first = false;
			const active = stamp(after, points, layout, occupied);
			const priorWet = hasCutoff ? new Set(last) : undefined;
			// Outside cells need signed distance only when they were wet on the preceding step.
			for (const index of last) {
				if (after[index] < 0) continue;
				const point = layout.position(index % columns, Math.floor(index / columns));
				after[index] = readPositiveBank(points, ...point);
			}
			last = active;
			[occupied, lastBuffer] = [lastBuffer, occupied];
			prepareCuts(active);
			if (!priorWet) {
				recorder.addStep({ year: step.year, distances: after, cuts, occupied: active });
				return;
			}
			const beforePoints = stations(step.beforeCutMm);
			stamp(before, beforePoints, layout, occupied);
			const events = eventCells(step, before, after, layout, beforePoints);
			for (const index of events.keys()) if (!priorWet.has(index)) events.delete(index);
			recorder.addStep({ year: step.year, distances: after, cuts, events });
		},
		copy(this: void) {
			return createSweep(source, layout, stationaryAtAnchor, {
				cuts: cuts.slice(),
				water: water.slice(),
				recorder: recorder.copy(),
				active: last.slice(),
				stationary
			});
		},
		read: recorder.read,
		hasSwept: recorder.hasSwept,
		water,
		cuts
	};
}
