/** Module: Composes seed-bound river migration and sediment into yearly valley views. */
import { defaults } from '../../../config/valley-evolution';
import { createPolygonIndex } from '../../core/polygon-index';
import { millimetersPerMeter } from '../../core/polyline';
import {
	channelMigrationRateMPerYear,
	readChannel,
	runChannelMigration,
	type ChannelStep
} from '../../domain/channel-migration';
import { createSedimentProfile, type Valley } from '../../domain/valley';
import { createReaches, createSource, readNearest } from './course';
import { createFieldReaders } from './field';
import { createOxbowReader } from './oxbows';
import { createSweep } from './sweep';
import { createResistance } from './resistance';
import { createReadings } from './readings';
import { createColumnReader, evolutionSedimentSlots, type ValleyEvolutionYear } from './columns';
import { createTerrain } from './terrain';
import { createValleyYear } from './valley-year';
import { createFrame, createGrid, createEvolutionWindow, type EvolutionWindow } from './window';

export {
	/** Selects the tightest central bend and its tangent for the default forecast window. */
	createEvolutionWindow,
	/** A metric window with a world center and downstream bearing. */
	type EvolutionWindow
};
export {
	/** Absolute sediment contacts alongside the public Valley contract. */
	type ValleyEvolutionYear,
	/** Sediment roles ordered from the base to the surface. */
	evolutionSedimentSlots
};

/** Forecast inputs with optional year range, window and migration rate multiplier. */
export type ValleyEvolutionOptions = Readonly<{
	valley: Valley;
	window?: EvolutionWindow;
	startYear?: number;
	endYear?: number;
	mobility?: number;
}>;

function createLakeGuard({ lakes }: Valley) {
	if (!lakes.length) return undefined;
	const index = createPolygonIndex(
		lakes.flatMap((lake) =>
			lake.rings.map((outline, ring) => ({
				id: `${lake.id}/${ring}`,
				outline
			}))
		)
	);
	return ({ nodesMm }: ChannelStep) => {
		for (let i = 2; i < nodesMm.length; i += 2) {
			const from = [
				nodesMm[i - 2] / millimetersPerMeter,
				nodesMm[i - 1] / millimetersPerMeter
			] as const;
			const to = [nodesMm[i] / millimetersPerMeter, nodesMm[i + 1] / millimetersPerMeter] as const;
			if (index.readSegment(from, to).length) throw new RangeError('reach-crosses-lake');
		}
	};
}

/** Precomputes a forecast once, then provides pure, order-independent terrain, water and strata reads.
 * The anchor preserves the original Valley's samples, course and reach identities (CITY-11).
 * Discrete cutoff IDs carry through oxbow fill (GROW-1). Scroll steps are terrain relief (MAT-2).
 * The section raster supplies material slots for later projection (MAT-8, MAT-11, LIB-8).
 */
export function createValleyEvolution({
	valley,
	window = createEvolutionWindow(valley),
	startYear = defaults.forecastStartYear,
	endYear = defaults.forecastEndYear,
	mobility = defaults.forecastMobility
}: ValleyEvolutionOptions) {
	const frame = createFrame(window);
	const layout = createGrid(frame, defaults.fieldPaddingM);
	const visible = createGrid(frame, /* Exact arithmetic: visible grid has no extra cells. */ 0);
	const source = createSource(valley, frame);
	const wetWidth = valley.course.wetWidth;
	const sweep = createSweep(source, layout, wetWidth);
	const history = runChannelMigration({
		xy: source.xy,
		width: valley.course.bankfullWidth,
		depth: source.source[0].depth,
		rate: mobility * channelMigrationRateMPerYear,
		startYear,
		endYear,
		readResistance: createResistance(valley, frame, layout, sweep.hasSwept),
		onStep: sweep.addStep,
		validateStep: createLakeGuard(valley)
	});
	const record = sweep.read();
	const cutoffs = history.cutoffs;
	const readOxbows = createOxbowReader(
		record,
		layout,
		sweep.cuts,
		sweep.water,
		valley.lakes,
		cutoffs
	);
	const sediments = createSedimentProfile(valley.seed);
	const anchor = Object.freeze({
		...Object.getOwnPropertyDescriptors(valley),
		readColumn: {
			value: createColumnReader(sediments, (x, y) => ({
				height: valley.sampleTerrain(x, y).height,
				age: /* Exact arithmetic: anchor has no elapsed years. */ 0
			})),
			enumerable: true
		}
	});
	const original: ValleyEvolutionYear = Object.freeze(
		Object.defineProperties({}, anchor)
	) as ValleyEvolutionYear;

	function readYear(year: number): ValleyEvolutionYear {
		if (year === startYear) return original;
		const channel = readChannel(history, year);
		const course = createReaches(valley, source, channel);
		const { columns } = layout.grid;
		const { lakes, wet } = readOxbows(year, (cell) => {
			const point = layout.position(cell % columns, Math.floor(cell / columns));
			const nearest = readNearest(course.stations, ...point);
			return !nearest.atEnd && nearest.distance <= nearest.width / 2;
		});
		const terrain = createTerrain({
			base: valley,
			course,
			record,
			layout,
			water: sweep.water,
			cuts: sweep.cuts,
			wet,
			year
		});
		return createValleyYear(
			valley,
			course,
			lakes,
			terrain,
			createColumnReader(sediments, terrain.readStrata)
		);
	}

	return Object.freeze({
		seed: valley.seed,
		revision: history.revision,
		window: frame.window,
		history,
		record,
		events: Object.freeze(
			cutoffs.map(({ year, id }) => Object.freeze({ year, id, kind: 'cutoff' as const }))
		),
		slots: evolutionSedimentSlots,
		readYear,
		...createFieldReaders(visible, readYear),
		readReadings: createReadings(valley, visible, layout, record, cutoffs, readYear)
	});
}
