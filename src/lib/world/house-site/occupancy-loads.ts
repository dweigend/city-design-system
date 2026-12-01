import { areaPaths, FillRule, intersect } from 'clipper2-ts';
import { measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readStoreyElevation } from '../../domain/cell-space';
import { readLevelIndex, type CityLattice, type StructuralColumn } from '../../domain/city-volume';
import type { JointLoad } from '../../domain/structure';
import type { PlacedParcelHouse } from './parcel';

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
	{ space, house }: PlacedParcelHouse,
	columns: HouseLoadBlock['columns'],
	options: LoadOptions,
	lattice: CityLattice,
	seats: ReturnType<typeof readBaySeats>,
	totals: Map<string, number>
) {
	const cells = new Map(space.cells.map((cell) => [cell.id, cell]));
	for (const { id, fromStorey, toStorey } of house.cells) {
		if (fromStorey >= toStorey) continue;
		const { quad } = required(cells.get(id), 'occupied fine cell');
		const shares = readPlanShares(quad, columns, options.linearToleranceM);
		const weightKNM = measurePolygon(quad).area * options.weightKNM3;
		for (let storey = fromStorey; storey < toStorey; storey++) {
			const bottomZ = readStoreyElevation(space, storey);
			const heightM = readStoreyElevation(space, storey + 1) - bottomZ;
			const middleZ =
				bottomZ + heightM / /* Exact arithmetic: midpoint inside the coarse band. */ 2;
			const level = Math.floor(readLevelIndex(lattice.datumZ, middleZ, lattice.levelHeightM));
			for (const { column, share } of shares) {
				const levels = seats.get(column);
				if (!levels) continue; // This part of a merged holding lies outside the study.
				const joints = required(levels.get(level), 'occupied storey bearing level');
				const forceKN = (heightM * weightKNM * share) / joints.length;
				for (const joint of joints) totals.set(joint, (totals.get(joint) ?? 0) + forceKN);
			}
		}
	}
}

/** Maps occupied fine-cell storeys to a detached list of downward loads on existing joint IDs.
 * Each block supplies all its member columns, including those outside a cropped lattice.
 * Uses occupied prism volume in m³, a nominal weight in kN/m³ and a plan tolerance in meters.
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
