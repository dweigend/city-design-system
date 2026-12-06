import { readChronology } from './chronology';
import { readEase } from '../../core/time-curve';
import { readChannelBed, readPointBar } from '../../domain/floodplain';
import { type SweepRecord, type SweepVisit } from '../../domain/sweep-record';
import { required } from '../../core/invariant';
import type { DrainageLake, Valley } from '../../domain/valley';
import { createWaterReader, readChannelSurface, type TerrainSample } from './water';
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
	lakes: readonly DrainageLake[];
	year: number;
};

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
	lake: DrainageLake,
	visit: SweepVisit,
	water: number,
	cut: number,
	bank: number,
	year: number
): Surface {
	return {
		sample: {
			height: oxbowBed(visit, water, water - cut, year),
			water: lake.level,
			bank,
			waterKind: 'lake',
			lakeId: lake.id
		},
		visit,
		cut: visit.deepest
	};
}

function drySurface(original: TerrainSample, bank: number): Surface {
	return {
		sample: {
			height: Math.max(original.height, original.water),
			water: original.water,
			bank,
			waterKind: null,
			lakeId: null
		}
	};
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
			bank,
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
	if (!isInnerBank || bank >= cell) return drySurface(original, bank);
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
	lakes,
	year
}: TerrainInputs) {
	const { cell } = layout.grid;
	const readWater = createWaterReader(course.reaches, lakes);

	function read(x: number, y: number): Surface {
		const original = base.sampleTerrain(x, y);
		const { index, visit, spacingCells } = readChronology(record, layout, x, y, year);
		const surface = readWater(x, y, original, wet.get(index));
		if (surface.kind === 'inherited') return { sample: { ...original, bank: surface.bank } };
		if (surface.kind === 'oxbow')
			return abandonedBed(
				surface.lake,
				required(visit, 'oxbow departure'),
				water[index],
				cuts[index],
				surface.bank,
				year
			);
		const nearest = readNearest(course.stations, x, y);
		const curvature =
			(1 - nearest.share) * course.curvature[nearest.index] +
			nearest.share * course.curvature[nearest.index + 1];
		if (surface.kind === 'channel') {
			if (surface.channel.kind === 'river' && !nearest.atEnd)
				return liveBed(nearest, surface.bank, curvature, visit);
			return { sample: readChannelSurface(surface.channel, original) };
		}
		if (nearest.atEnd) return drySurface(original, surface.bank);
		const isInnerBank = nearest.side * curvature >= 0;
		const riverBank = Math.max(0, nearest.distance - nearest.width / 2);
		const unchanged = !visit && original.waterKind !== 'river';
		const shape = unchanged
			? readUncutBank(original, nearest, riverBank, cell, isInnerBank)
			: exposedBed(
					nearest,
					riverBank,
					isInnerBank,
					readBar(visit, water[index], cuts[index], nearest.water, year, spacingCells),
					cell,
					original,
					visit
				);
		return { ...shape, sample: { ...shape.sample, bank: surface.bank } };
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
