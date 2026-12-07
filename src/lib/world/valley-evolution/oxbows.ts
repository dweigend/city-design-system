import type { ChannelCutoff } from '../../domain/channel-migration';
import { readOxbowBed, readPointBar } from '../../domain/floodplain';
import { readSweep, type SweepRecord, type SweepVisit } from '../../domain/sweep-record';
import type { DrainageLake } from '../../domain/valley';
import type { EvolutionGrid } from './window';
import { createCellShore } from './cell-shore';

const ordinalPrefix = 'cutoff/';
const neckShare = /* Exact arithmetic: the ring's end has zero proximity to the middle. */ 0;
export function oxbowBed(visit: SweepVisit, water: number, depth: number, year: number) {
	const age = year - visit.leaveYear;
	return readOxbowBed(
		visit.deepest,
		readPointBar(water, age, neckShare),
		age,
		visit.event?.share ?? neckShare,
		depth
	);
}

function groupCells(record: SweepRecord) {
	const groups = new Map<number, number[]>();
	if (record.kind.length) {
		const { offsets, kind, eventOrdinal } = record;
		for (let cell = 0; cell < offsets.length - 1; cell++) {
			for (let i = offsets[cell]; i < offsets[cell + 1]; i++) {
				if (!kind[i]) continue;
				const ordinal = eventOrdinal[i];
				let cells = groups.get(ordinal);
				if (!cells) groups.set(ordinal, (cells = []));
				if (cells.at(-1) !== cell) cells.push(cell);
			}
		}
	}
	return groups;
}

type OxbowRaster = (cell: number) => boolean;

function matchesEvent(visit: SweepVisit | undefined, ordinal: number): visit is SweepVisit {
	return visit?.event?.ordinal === ordinal;
}

function readLake(
	id: number,
	ordinal: number,
	cells: readonly number[],
	year: number,
	record: SweepRecord,
	layout: EvolutionGrid,
	cuts: Float64Array,
	water: Float64Array,
	isOccupied: OxbowRaster
) {
	const { cell } = layout.grid;
	let level = Infinity;
	for (const index of cells) level = Math.min(level, water[index]);
	const waterCells: number[] = [];
	let depth = 0;
	for (const index of cells) {
		const visit = readSweep(record, index, year);
		if (!matchesEvent(visit, ordinal) || isOccupied(index)) continue;
		const bed = oxbowBed(visit, water[index], water[index] - cuts[index], year);
		if (bed >= level) continue;
		depth = Math.max(depth, level - bed);
		waterCells.push(index);
	}
	if (!waterCells.length) return undefined;
	const shape = createCellShore(waterCells, layout);
	const lake: DrainageLake = Object.freeze({
		id,
		level,
		sillElevation: level,
		area: waterCells.length * cell * cell,
		outlet: shape.vertices[0],
		downstream: null,
		depth,
		...shape
	});
	return { lake, waterCells };
}

export function createOxbowReader(
	record: SweepRecord,
	layout: EvolutionGrid,
	cuts: Float64Array,
	water: Float64Array,
	baseLakes: readonly DrainageLake[],
	events: readonly ChannelCutoff[]
) {
	const firstId = baseLakes.reduce(
		(id, lake) => Math.max(id, lake.id + 1),
		/* Exact arithmetic: lake IDs reserve zero for no lake. */ 1
	);
	const groups = events.length ? groupCells(record) : new Map<number, number[]>();
	return (year: number, isOccupied: OxbowRaster) => {
		const lakes: DrainageLake[] = [];
		const wet = new Map<number, DrainageLake>();
		for (const { id, year: cutoffYear } of events) {
			if (cutoffYear > year) break;
			const ordinal = Number(id.slice(ordinalPrefix.length));
			const cells = groups.get(ordinal);
			if (!cells) continue;
			const entry = readLake(
				firstId + ordinal,
				ordinal,
				cells,
				year,
				record,
				layout,
				cuts,
				water,
				isOccupied
			);
			if (!entry) continue;
			for (const index of entry.waterCells) wet.set(index, entry.lake);
			lakes.push(entry.lake);
		}
		return { lakes: lakes.length ? Object.freeze([...baseLakes, ...lakes]) : baseLakes, wet };
	};
}
