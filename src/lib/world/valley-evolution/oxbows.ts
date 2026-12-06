import type { Vec2 } from '../../core/geometry';
import type { ChannelCutoff } from '../../domain/channel-migration';
import { readOxbowBed, readPointBar } from '../../domain/floodplain';
import { readSweep, type SweepRecord, type SweepVisit } from '../../domain/sweep-record';
import type { DrainageLake } from '../../domain/valley';
import type { EvolutionGrid } from './window';

const ordinalPrefix = 'cutoff/';
const neckShare = /* Exact arithmetic: the ring's end has zero proximity to the middle. */ 0;
const quadTriangles = /* Exact arithmetic: indices of two triangles in a four-corner cell. */ [
	0, 1, 2, 0, 2, 3
];
const quadOffset = /* Exact arithmetic: half-cell corners in counterclockwise order. */ [
	[-0.5, -0.5],
	[0.5, -0.5],
	[0.5, 0.5],
	[-0.5, 0.5]
] as const;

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
	const { cell, columns } = layout.grid;
	let level = Infinity;
	for (const index of cells) level = Math.min(level, water[index]);
	const vertices: Vec2[] = [];
	const indices: number[] = [];
	const waterCells: number[] = [];
	let depth = 0;
	for (const index of cells) {
		const visit = readSweep(record, index, year);
		if (!matchesEvent(visit, ordinal) || isOccupied(index)) continue;
		const bed = oxbowBed(visit, water[index], water[index] - cuts[index], year);
		if (bed >= level) continue;
		depth = Math.max(depth, level - bed);
		const column = index % columns;
		const row = Math.floor(index / columns);
		const first = vertices.length;
		for (const [dx, dy] of quadOffset)
			vertices.push(Object.freeze(layout.position(column + dx, row + dy)));
		for (const corner of quadTriangles) indices.push(first + corner);
		waterCells.push(index);
	}
	if (!waterCells.length) return undefined;
	const rings = waterCells.map((_, i) => {
		const quad = vertices.slice(i * quadOffset.length, (i + 1) * quadOffset.length);
		return Object.freeze([...quad, quad[0]]);
	});
	const lake: DrainageLake = Object.freeze({
		id,
		level,
		sillElevation: level,
		area: waterCells.length * cell * cell,
		outlet: vertices[0],
		downstream: null,
		depth,
		rings: Object.freeze(rings),
		vertices: Object.freeze(vertices),
		indices: Object.freeze(indices)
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
		/* Exact arithmetic: lake IDs start at zero. */ 0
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
