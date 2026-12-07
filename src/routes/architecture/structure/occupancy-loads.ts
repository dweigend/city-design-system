import { areaPaths, FillRule, intersect } from 'clipper2-ts';
import { measurePolygon, type Vec2 } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import {
	readLevelIndex,
	type CityLattice,
	type StructuralColumn
} from '../../../lib/domain/city-volume';
import type { JointLoad } from '../../../lib/domain/structure';
import type { PlacedParcelHouse } from '../../../lib/world/city-growth';

export type HouseLoadBlock = Readonly<{
	columns: readonly StructuralColumn[];
	houses: readonly PlacedParcelHouse[];
}>;

type LoadOptions = Readonly<{ weightKNM3: number; linearToleranceM: number }>;

function readPlanShares(
	quad: readonly Vec2[],
	columns: HouseLoadBlock['columns'],
	toleranceM: number
) {
	if (columns.length === 1)
		return [
			{
				column: columns[0].planCellId,
				share: /* Exact arithmetic: a single column receives the whole load. */ 1
			}
		];
	const [ox, oy] = quad[0];
	// Use a local integer lattice with a quantum below the parcel contact tolerance.
	const quantumM = toleranceM / (2 * 2);
	const point = (x: number, y: number) => ({
		x: Math.round((x - ox) / quantumM),
		y: Math.round((y - oy) / quantumM)
	});
	const subject = [quad.map(([x, y]) => point(x, y))];
	const areas = columns.map(({ planCellId: column, corners }) => ({
		column,
		area: areaPaths(
			intersect(subject, [corners.map(({ position: [x, y] }) => point(x, y))], FillRule.NonZero)
		)
	}));
	const total = areas.reduce((sum, { area }) => sum + area, 0);
	if (!(total > 0)) throw new RangeError('Occupied fine cell has no structural column');
	return areas
		.filter(({ area }) => area > 0)
		.map(({ column, area }) => ({ column, share: area / total }));
}

function readBaySeats(lattice: CityLattice) {
	const elevations = new Map(lattice.nodes.map(({ id, position }) => [id, position[2]]));
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const seats = new Map<string, Map<number, Set<string>>>();
	for (const { bay, faces } of lattice.solids) {
		const { planCellId, level } = required(bays.get(bay), 'structural bay');
		let levels = seats.get(planCellId);
		if (!levels) seats.set(planCellId, (levels = new Map<number, Set<string>>()));
		let joints = levels.get(level);
		if (!joints) levels.set(level, (joints = new Set()));
		for (const face of faces) for (const id of face) joints.add(id);
	}
	return new Map(
		Array.from(seats, ([column, levels]) => [
			column,
			new Map(
				Array.from(levels, ([level, joints]) => {
					const ids = [...joints].sort();
					const elevation = (id: string) => required(elevations.get(id), 'bearing joint');
					const top = Math.max(...ids.map(elevation));
					return [level, ids.filter((id) => elevation(id) === top)] as const;
				})
			)
		])
	);
}

function addHouseLoads(
	{ build }: PlacedParcelHouse,
	columns: HouseLoadBlock['columns'],
	options: LoadOptions,
	lattice: CityLattice,
	seats: ReturnType<typeof readBaySeats>,
	totals: Map<string, number>
) {
	for (const { footprintM, bounds } of build.geometry.bodies) {
		const bottom = bounds.min[2];
		const top = bounds.max[2];
		const shares = readPlanShares(footprintM, columns, options.linearToleranceM);
		const weightKNM = measurePolygon(footprintM).area * options.weightKNM3;
		const { datumZ, levelHeightM } = lattice;
		const first = Math.floor(readLevelIndex(datumZ, bottom, levelHeightM));
		const end = Math.ceil(readLevelIndex(datumZ, top, levelHeightM));
		for (let level = first; level < end; level++) {
			const floorZ = datumZ + level * levelHeightM;
			const rise = Math.min(top, floorZ + levelHeightM) - Math.max(bottom, floorZ);
			if (rise <= options.linearToleranceM) continue;
			for (const { column, share } of shares) {
				const levels = seats.get(column);
				if (!levels) continue; // This part of a merged holding lies outside the study.
				const joints = required(levels.get(level), 'occupied body bearing level');
				const forceKN = (rise * weightKNM * share) / joints.length;
				for (const joint of joints) totals.set(joint, (totals.get(joint) ?? 0) + forceKN);
			}
		}
	}
}

/** Maps built house bodies to a detached list of downward loads on existing joint IDs.
 * Each block supplies all its member columns, including those outside a cropped lattice.
 * Uses occupied body volume in m³, a nominal weight in kN/m³ and a plan tolerance in meters.
 * Loads are aggregated once per joint in ascending ID order. Omitted columns retain their share
 * outside the result. Throws for invalid load parameters or an occupied band without a seat. */
export function readHouseOccupancyLoads(
	lattice: CityLattice,
	blocks: readonly HouseLoadBlock[],
	options: LoadOptions
): readonly JointLoad[] {
	const { weightKNM3, linearToleranceM } = options;
	if (
		!Number.isFinite(weightKNM3) ||
		weightKNM3 < 0 ||
		!Number.isFinite(linearToleranceM) ||
		linearToleranceM <= 0
	)
		throw new RangeError('Invalid house occupancy load parameters');
	if (weightKNM3 === 0) return Object.freeze([]);
	const seats = readBaySeats(lattice);
	const totals = new Map<string, number>();
	for (const { columns, houses } of blocks) {
		for (const house of houses) addHouseLoads(house, columns, options, lattice, seats, totals);
	}
	return Object.freeze(
		[...totals.keys()]
			.sort()
			.map((joint) => Object.freeze({ joint, forceKN: required(totals.get(joint), 'joint load') }))
	);
}
