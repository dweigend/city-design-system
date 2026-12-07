import { defaults } from '../../../config/valley-evolution';
import { readChronology } from './chronology';
import { readEase } from '../../core/time-curve';
import { readChannelBed, readPointBar } from '../../domain/floodplain';
import { type SweepRecord, type SweepVisit } from '../../domain/sweep-record';
import { required } from '../../core/invariant';
import type { DrainageLake, Valley } from '../../domain/valley';
import { blendAnchor, createWaterReader, readChannelSurface, type TerrainSample } from './water';
import type { EvolvedCourse } from './course';
import { createCourseReader } from './course-reader';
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
	anchorShare: number;
};

type Surface = { sample: TerrainSample; cut?: number; visit?: SweepVisit };
type Nearest = ReturnType<ReturnType<typeof createCourseReader>>;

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

function exposedBed(
	nearest: Nearest,
	bank: number,
	isInnerBank: boolean,
	bar: number,
	cell: number,
	original: TerrainSample,
	visit?: SweepVisit
): Surface {
	const run = isInnerBank ? cell : cell * defaults.outerBankBlendShare;
	const blend = readEase('smooth', bank / run);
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
		cut: visit?.deepest ?? (original.waterKind === 'river' ? original.height : undefined)
	};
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
	year,
	anchorShare
}: TerrainInputs) {
	const { cell } = layout.grid;
	const readWater = createWaterReader(course.reaches, lakes);
	const readNearest = createCourseReader(course.stations);

	function readEvolved(x: number, y: number, original: TerrainSample): Surface {
		const chronology = readChronology(record, layout, water, x, y, year);
		const { index, visit } = chronology;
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
		const nearest = readNearest(x, y);
		const curvature =
			(1 - nearest.share) * course.curvature[nearest.index] +
			nearest.share * course.curvature[nearest.index + 1];
		if (surface.kind === 'channel') {
			if (surface.channel.kind === 'river' && !nearest.atEnd)
				return liveBed(nearest, surface.bank, curvature, visit);
			return { sample: readChannelSurface(surface.channel, original) };
		}
		return readDry(original, nearest, curvature, surface.bank, chronology);
	}

	function readDry(
		original: TerrainSample,
		nearest: Nearest,
		curvature: number,
		bank: number,
		{ index, visit, coverage, age, level }: ReturnType<typeof readChronology>
	): Surface {
		if (nearest.atEnd) return drySurface(original, bank);
		const isInnerBank = nearest.side * curvature >= 0;
		const riverBank = Math.max(0, nearest.distance - nearest.width / 2);
		if (coverage === 0 && !visit && original.waterKind !== 'river' && riverBank >= cell)
			return drySurface(original, bank);
		const inherited =
			original.waterKind === 'river' ? nearest.water : Math.max(original.height, original.water);
		const slope = readPointBar(level ?? nearest.water, age, coverage);
		const grade = inherited + (slope - inherited) * coverage;
		const bar = visit?.event
			? oxbowBed(visit, water[index], water[index] - cuts[index], year)
			: grade;
		const shape = exposedBed(nearest, riverBank, isInnerBank, bar, cell, original, visit);
		return { ...shape, sample: { ...shape.sample, bank } };
	}

	function read(x: number, y: number): Surface {
		const original = base.sampleTerrain(x, y);
		const evolved = readEvolved(x, y, original);
		if (anchorShare >= 1) return evolved;
		return { ...evolved, sample: blendAnchor(original, evolved.sample, anchorShare) };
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
