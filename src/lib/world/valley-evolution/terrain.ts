import { defaults } from '../../../config/valley-evolution';
import { readEase } from '../../core/time-curve';
import { readChannelBed, readPointBar, scrollIntervalYears } from '../../domain/floodplain';
import { readSweep, type SweepRecord, type SweepVisit } from '../../domain/sweep-record';
import { type DrainageLake, type Valley } from '../../domain/valley';
import { readNearest, type EvolvedCourse } from './course';
import { oxbowBed } from './oxbows';
import type { EvolutionGrid } from './window';

type TerrainInputs = {
	base: Valley;
	course: EvolvedCourse;
	record: SweepRecord;
	layout: EvolutionGrid;
	water: Float64Array;
	cuts: Float64Array;
	wet: ReadonlyMap<number, DrainageLake>;
	year: number;
};

type TerrainSample = ReturnType<Valley['sampleTerrain']>;

function readMigrationVisit(record: SweepRecord, index: number, year: number) {
	const visit = readSweep(record, index, year);
	return visit?.event ? undefined : visit;
}

function readChronology(
	record: SweepRecord,
	layout: EvolutionGrid,
	x: number,
	y: number,
	year: number
) {
	const [column, row] = layout.coordinates(x, y);
	const i = Math.round(column);
	const j = Math.round(row);
	const index = layout.index(i, j);
	const visit = readSweep(record, index, year);
	if (!visit || visit.event)
		return { index, visit, spacingCells: /* Exact arithmetic: no readable tread spacing. */ 0 };
	const xSide = column < i ? -1 : 1;
	const ySide = row < j ? -1 : 1;
	const east = readMigrationVisit(record, layout.index(i + xSide, j), year);
	const north = readMigrationVisit(record, layout.index(i, j + ySide), year);
	const diagonal = readMigrationVisit(record, layout.index(i + xSide, j + ySide), year);
	if (!east || !north || !diagonal)
		return { index, visit, spacingCells: /* Exact arithmetic: no readable tread spacing. */ 0 };
	const t = Math.abs(column - i);
	const s = Math.abs(row - j);
	const dx = east.leaveYear - visit.leaveYear;
	const dy = north.leaveYear - visit.leaveYear;
	const leaveYear =
		(1 - s) * (visit.leaveYear + t * dx) + s * ((1 - t) * north.leaveYear + t * diagonal.leaveYear);
	const gradient = Math.sqrt(dx * dx + dy * dy);
	return {
		index,
		visit: { ...visit, leaveYear },
		spacingCells: gradient === 0 ? Infinity : scrollIntervalYears / gradient
	};
}

type Surface = { sample: TerrainSample; cut?: number; visit?: SweepVisit };
type Nearest = ReturnType<typeof readNearest>;

function liveBed(nearest: Nearest, bank: number, curvature: number, visit?: SweepVisit): Surface {
	const height = readChannelBed(
		nearest.water,
		nearest.depth,
		(nearest.side * nearest.distance * 2) / nearest.width,
		curvature * nearest.width
	);
	return {
		sample: { height, water: nearest.water, bank, waterKind: 'river', lakeId: null },
		visit,
		cut: Math.min(height, visit?.deepest ?? Infinity)
	};
}

function abandonedBed(
	lake: DrainageLake | undefined,
	visit: SweepVisit | undefined,
	water: number,
	cut: number,
	cell: number,
	year: number
): Surface | undefined {
	if (!lake || !visit?.event) return undefined;
	return {
		sample: {
			height: oxbowBed(visit, water, water - cut, year),
			water: lake.level,
			bank: -cell / 2,
			waterKind: 'lake',
			lakeId: lake.id
		},
		visit,
		cut: visit.deepest
	};
}

function keptWater(sample: TerrainSample) {
	return sample.waterKind === 'lake' || sample.waterKind === 'tributary';
}

function readBar(
	visit: SweepVisit | undefined,
	water: number,
	referenceCut: number,
	currentWater: number,
	year: number,
	spacing: number
) {
	const age = visit ? year - visit.leaveYear : /* Exact arithmetic: freshly exposed ground. */ 0;
	if (visit?.event) return oxbowBed(visit, water, water - referenceCut, year);
	return readPointBar(visit ? water : currentWater, age, spacing);
}

function exposedBed(
	nearest: Nearest,
	bank: number,
	isInnerBank: boolean,
	bar: number,
	cell: number,
	original: TerrainSample,
	visit?: SweepVisit
): Surface {
	const blend = isInnerBank ? readEase('smooth', bank / cell) : 1;
	const height = nearest.water + (bar - nearest.water) * blend;
	return {
		sample: {
			height,
			water: Math.min(nearest.water, height),
			bank: Math.min(defaults.bankLimitM, bank),
			waterKind: null,
			lakeId: null
		},
		visit,
		cut: visit?.deepest ?? original.height
	};
}

function readUncutBank(
	original: TerrainSample,
	nearest: Nearest,
	bank: number,
	cell: number,
	isInnerBank: boolean
): Surface {
	if (!isInnerBank || bank >= cell) return { sample: original };
	const bar = Math.max(original.height, nearest.water);
	const { sample } = exposedBed(nearest, bank, isInnerBank, bar, cell, original);
	return { sample };
}

export function createTerrain({
	base,
	course,
	record,
	layout,
	water,
	cuts,
	wet,
	year
}: TerrainInputs) {
	const { cell } = layout.grid;

	function read(x: number, y: number): Surface {
		const original = base.sampleTerrain(x, y);
		const nearest = readNearest(course.stations, x, y);
		if (nearest.atEnd) return { sample: original };
		const { index, visit, spacingCells } = readChronology(record, layout, x, y, year);
		const bank = nearest.distance - nearest.width / 2;
		const curvature =
			(1 - nearest.share) * course.curvature[nearest.index] +
			nearest.share * course.curvature[nearest.index + 1];
		if (bank <= 0) return liveBed(nearest, bank, curvature, visit);
		if (keptWater(original)) return { sample: original };
		const oxbow = abandonedBed(wet.get(index), visit, water[index], cuts[index], cell, year);
		if (oxbow) return oxbow;
		const isInnerBank = nearest.side * curvature >= 0;
		const unchanged = !visit && original.waterKind !== 'river';
		if (unchanged) return readUncutBank(original, nearest, bank, cell, isInnerBank);
		const bar = readBar(visit, water[index], cuts[index], nearest.water, year, spacingCells);
		return exposedBed(nearest, bank, isInnerBank, bar, cell, original, visit);
	}

	return {
		sampleTerrain(x: number, y: number): TerrainSample {
			return read(x, y).sample;
		},
		readStrata(this: void, x: number, y: number) {
			const { sample, cut, visit } = read(x, y);
			return { height: sample.height, cut, age: visit ? year - visit.leaveYear : 0 };
		}
	};
}
