import { required } from '../../core/invariant';
import type { Occupancy } from '../../domain/module-body';
import { bodyPlacementDefaults, readPortRef } from '../../domain/module-body';
import { createOccupiedSite, type ConstraintSolveParameters } from '../architecture-graph';
import { defaults } from '../../../config/tectonic-studies';
import type { TectonicRecipe } from './tectonic-run';
import type { Bay, TectonicSite } from './tectonic-site';
import { east, half, north, south, west, ground, unit, pair } from './tectonic-parts';

const center = /* Exact arithmetic: central integer bay and foundation level. */ [0, 0] as const;
const next = /* Exact arithmetic: bay one step east of the central bay. */ [1, 0] as const;
const back = /* Exact arithmetic: bay one step north of the central bay. */ [0, 1] as const;
const left = /* Exact arithmetic: two bays west of the central bay. */ [-2, 0] as const;
const far = /* Exact arithmetic: two bays east of the central bay. */ [2, 0] as const;

const occupy = (site: TectonicSite, body: string, bay: Bay, count: number) =>
	Array.from({ length: count }, (_, level) => [site.cell(bay, level), body] as const);

export function mergeStepped(site: TectonicSite, storeys: number): TectonicRecipe {
	const existing = 'tall-body';
	const adjacent = 'lower-body';
	const merged = 'stepped-union';
	const source = new Map([
		...occupy(site, existing, center, storeys),
		...occupy(site, adjacent, next, unit)
	]);
	const constraints: ConstraintSolveParameters = {
		mode: 'cells',
		grammar: { archetypes: [{ id: 'existing', weight: unit, ports: [] }], neighbors: [] },
		graph: { cells: [...source.keys()].map((id) => ({ id })), edges: [] },
		merges: [{ into: merged, owners: [existing, adjacent] }]
	};
	return {
		occupancy: source,
		constraints,
		bodyPlacements: [{ ...bodyPlacementDefaults, body: merged }]
	};
}

export function readGridBodies(site: TectonicSite, occupancy: Occupancy) {
	return createOccupiedSite({ site: site.site, occupancy }).structureSite.bodies;
}

export function readGridPort(
	site: TectonicSite,
	occupancy: Occupancy,
	body: string,
	bay: Bay,
	level: number,
	direction: number
) {
	const x = Number(direction === east) - Number(direction === west);
	const y = Number(direction === north) - Number(direction === south);
	const cell = site.cell(bay, level);
	const module = required(
		readGridBodies(site, occupancy).find(({ id }) => id === body),
		body
	);
	return readPortRef(
		required(
			module.ports.find(
				({ role, frame }) =>
					role.cell === cell &&
					frame.normal[0] === x &&
					frame.normal[1] === y &&
					frame.normal[2] === 0
			),
			`${body} level ${level} side ${direction}`
		)
	);
}

export function circulationPair(
	site: TectonicSite,
	storeys: number,
	mode: 'deck' | 'tube' | 'straight'
) {
	const tower = 'east-house';
	const block = 'west-house';
	const eastBay = mode === 'straight' ? far : center;
	const occupancy = new Map([
		...occupy(site, block, left, storeys),
		...occupy(site, tower, eastBay, storeys),
		...(mode === 'straight' ? occupy(site, 'central-house', back, storeys) : [])
	]);
	const top = storeys - 1;
	const stop = (name: string, bay: Bay, level: number, direction: number) =>
		readGridPort(site, occupancy, name, bay, level, direction);
	if (mode === 'straight')
		return {
			occupancy,
			bodyPlacements: [block, tower].map((body) => ({ ...bodyPlacementDefaults, body })),
			stair: {
				id: 'street-stair',
				figure: mode,
				widthM: defaults.tectonicStairWidthM,
				plinth: true,
				stops: [stop(block, left, ground, south), stop(tower, eastBay, unit, south)]
			}
		} satisfies TectonicRecipe;
	return {
		occupancy,
		bodySpans: [
			{
				mode,
				ends: [stop(block, left, top, east), stop(tower, eastBay, top, west)]
			}
		]
	} satisfies TectonicRecipe;
}

export function dockedSpindle(site: TectonicSite, wrapping: boolean) {
	const spindle = 'spindle';
	const storeys = defaults.spindleStoreys;
	const level = Math.floor(storeys * half);
	const docks = [
		{ id: 'entry-terrace', level: unit, direction: '+y', column: back },
		{ id: 'docked-pavilion', level, direction: '+x', column: next },
		{ id: 'crown-terrace', level: storeys - 1, direction: '+y', column: back }
	] as const;
	const occupancy = new Map([
		...occupy(site, spindle, center, storeys),
		...docks.map(({ id, level, column }) => [site.cell(column, level), id] as const)
	]);
	const stops = Array.from({ length: storeys }, (_, level) =>
		readGridPort(site, occupancy, spindle, center, level, level % pair ? west : south)
	);
	return {
		coreDock: {
			id: spindle,
			column: site.column(center),
			storeys,
			docks: docks.map(({ id, level, direction, column }) => ({
				id,
				level,
				direction,
				storeys: unit,
				columns: [site.column(column)]
			}))
		},
		bodyPlacements: docks.map(({ id }) => ({ ...bodyPlacementDefaults, body: id })),
		...(wrapping && { stair: { id: 'wraparound', figure: 'zigzag', stops } })
	} satisfies TectonicRecipe;
}
