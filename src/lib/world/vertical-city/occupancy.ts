import { defaults } from '../../../config/vertical-city';
import type { Vec2, Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { Random } from '../../core/random';
import {
	createObjectPort,
	objectPortVersion,
	readPortPoint,
	type PortFrame
} from '../../core/object';
import type { FineCell } from '../../domain/cell-space';
import { readEntranceSide } from '../../domain/massing';
import { accessDeckThicknessM, type MovementNode } from '../../domain/movement-network';
import type { PlacedParcelHouse } from '../house-site';
import { contains, rectangle } from './polygon';
import { face } from './face';
import { built, carvedEntrance, groundPaths } from './circulation';
import type { BuildingPort, VerticalRole, VerticalSolid } from './types';

export type Run = Readonly<{
	id: string;
	cellId: string;
	side: number;
	datumIndex: number;
	footprint: readonly Vec2[];
	from: Vec3;
	to: Vec3;
}>;

export type TerminalStock = Readonly<{
	building: PlacedParcelHouse;
	owner: string;
	ports: readonly BuildingPort[];
	solids: readonly VerticalSolid[];
	runs: readonly Run[];
	door?: Readonly<{ cellId: string; side: number; origin: Vec3 }>;
	entranceStair?: readonly [Vec3, Vec3];
	entranceLanding?: Readonly<{ cellId: string; outline: readonly Vec2[] }>;
}>;

const groundBand = /* Exact arithmetic: initial occupied band. */ 0;
const centerline = /* Exact arithmetic: coordinate at the core centerline. */ 0;
const facePlane = /* Exact arithmetic: zero depth lies on the face plane. */ 0;

function layout(frame: PortFrame, bandHeight: number) {
	const { landingDepthM, coreStairWidthM, walkingWidthM, coreStairRunRatio } = defaults;
	const half = coreStairWidthM / 2;
	const start = landingDepthM;
	const end = start + bandHeight * coreStairRunRatio;
	const hall = half + walkingWidthM / 2;
	const point = (side: number, depth: number, rise = facePlane): Vec3 => {
		const [x, y, z] = readPortPoint(frame, [side, rise]);
		return [x - frame.normal[0] * depth, y - frame.normal[1] * depth, z];
	};
	const plan = (side: number, depth: number): Vec2 => {
		const [x, y] = point(side, depth);
		return [x, y];
	};
	const ring = (left: number, right: number, near: number, far: number) =>
		rectangle(left, right, near, far).map(([u, v]) => plan(u, v));
	return {
		point,
		start,
		end,
		hall,
		footprint: ring(-half, hall + walkingWidthM / 2, facePlane, end + landingDepthM),
		void: ring(-half, half, start, end)
	};
}

/** Validated route from a public portal to a building entrance, in world meters. */
export type EntranceApproach = Readonly<{
	via: readonly Vec3[];
	stair?: readonly [Vec3, Vec3];
}>;

type GroundAccess = Readonly<{
	ground: MovementNode;
	readApproach: (from: Vec3, to: PortFrame) => EntranceApproach | undefined;
}>;

function terminalStock(
	building: PlacedParcelHouse,
	owner: string,
	cell: FineCell,
	side: number,
	path: readonly Vec3[],
	ground: MovementNode,
	out: boolean,
	peopleOnly: boolean
) {
	const ports: BuildingPort[] = [];
	const runs: Run[] = [];
	const stack = building.space.storeyElevationsM;
	const maximumRiseM = Math.max(...building.space.storeyHeightsM);
	const { walkingWidthM, wallM, headroomM, deckM, pipeOffsetM, pipeHeightM } = defaults;
	const pipeHalf = defaults.pipeDiameterM / 2 + defaults.pipeClearanceM;
	const apertureHalf = walkingWidthM / 2 + wallM + wallM;
	let via = [...path];
	const roles: readonly VerticalRole[] = peopleOnly ? ['people'] : ['people', 'water', 'energy'];
	for (let band = 0; built(building, cell.id, band); band++) {
		const bottom = stack[band];
		if (peopleOnly && bottom - stack[0] > defaults.skywalkSurveyHeightM) break;
		const height = stack[band + 1] - bottom;
		if (height < headroomM + Math.max(accessDeckThicknessM, deckM + wallM)) break;
		const { frame, length } = face(cell, side, bottom);
		const core = layout(frame, maximumRiseM);
		if (length / 2 < pipeOffsetM + pipeHalf + wallM || !contains(cell.quad, core.footprint)) break;
		const hallNear = core.point(core.hall, core.start);
		const from = core.point(centerline, core.start);
		const to = core.point(centerline, core.end, height);
		const neighbour = cell.sides[side].neighbour;
		if (
			band > 0 &&
			(!peopleOnly || bottom - stack[0] >= defaults.skywalkMinimumHeightM) &&
			(!neighbour || !built(building, neighbour, band))
		) {
			const datumIndex = building.space.datumIndex + band;
			const landing = [...via, hallNear, core.point(centerline, core.start)];
			const address = [
				owner,
				cell.id,
				cell.cornerIds[side],
				cell.cornerIds[(side + 1) % cell.quad.length],
				datumIndex
			];
			for (const role of roles) {
				const people = role === 'people';
				const offset = people ? 0 : (role === 'water') === out ? -pipeOffsetM : pipeOffsetM;
				const z = people ? 0 : pipeHeightM;
				const origin = readPortPoint(frame, [offset, z]);
				const socket = encodeKey([...address.slice(1), role, 'main']);
				const half = people
					? peopleOnly
						? Math.min(
								length / 2 - wallM,
								(walkingWidthM / 2 + wallM) / defaults.skywalkMinNormalDot
							)
						: apertureHalf
					: pipeHalf + wallM;
				const aperture = rectangle(
					-half,
					half,
					people ? -deckM - wallM : -half,
					people ? headroomM + wallM * 2 : half
				);
				const riserTop = core.point(offset, wallM * 2, z);
				const riserBase: Vec3 = [riserTop[0], riserTop[1], stack[0] + pipeHeightM];
				if (!people && !contains(cell.quad, [[riserTop[0], riserTop[1]]])) continue;
				ports.push({
					id: encodeKey([owner, socket]),
					cellId: cell.id,
					side,
					datumIndex,
					state: 'exposed',
					object: createObjectPort<VerticalRole>({
						version: objectPortVersion,
						owner,
						socket,
						role,
						frame: { ...frame, origin },
						aperture
					}),
					access: people
						? { kind: 'people', ground, via: landing }
						: {
								kind: 'service',
								direction: out ? 'out' : 'in',
								riser: [riserBase, riserTop, origin]
							}
				});
			}
		}
		if (!built(building, cell.id, band + 1)) break;
		runs.push({
			id: encodeKey([cell.id, side, building.space.datumIndex + band]),
			datumIndex: building.space.datumIndex + band + 1,
			cellId: cell.id,
			side,
			footprint: core.void,
			from,
			to
		});
		via = [
			...via,
			hallNear,
			from,
			to,
			core.point(core.hall, core.end, height),
			core.point(core.hall, core.start, height)
		];
	}
	return { ports, runs };
}

export function readTerminalStock(
	{ building, owner, solids }: ReturnType<typeof readOccupiedBuilding>,
	access: GroundAccess | undefined,
	peopleOnly = false
): TerminalStock {
	const { house, space } = building;
	const stock = { building, owner, solids, ports: [] as BuildingPort[], runs: [] as Run[] };
	const entrance = readEntranceSide(space, house.entrances);
	if (!access || !entrance) return stock;
	const { frame, length } = face(entrance.cell, entrance.index, space.baseZ);
	if (length < defaults.walkingWidthM + defaults.wallM) return stock;
	const carved = built(building, entrance.cell.id, groundBand)
		? undefined
		: carvedEntrance(building, entrance.cell, frame);
	if (!carved && !built(building, entrance.cell.id, groundBand)) return stock;
	const origin = carved?.ground ?? frame.origin;
	const approach = access.readApproach(access.ground.position, { ...frame, origin });
	if (!approach) return stock;
	const paths = groundPaths(
		building,
		entrance.cell,
		carved ? [origin, carved.top] : [origin],
		carved?.landing
	);
	const out =
		Random.create({ seed: house.inputs.seed }).derive('service-direction').seed %
			/* Exact arithmetic: the two directions partition the seed by parity. */ 2 ===
		0;
	for (const cell of space.cells) {
		const path = paths.get(cell.id);
		if (!path) continue;
		for (const [side] of cell.sides.entries()) {
			const terminals = terminalStock(
				building,
				owner,
				cell,
				side,
				[...approach.via, ...path],
				access.ground,
				out,
				peopleOnly
			);
			if (!terminals.ports.length) continue;
			stock.ports.push(...terminals.ports);
			stock.runs.push(...terminals.runs);
		}
	}
	return {
		...stock,
		door: { cellId: entrance.cell.id, side: entrance.index, origin },
		entranceStair: carved?.stair ?? approach.stair,
		entranceLanding: carved ? { cellId: entrance.cell.id, outline: carved.landing } : undefined
	};
}

export function readOccupiedBuilding(planId: string, building: PlacedParcelHouse) {
	const { house, space, groundZ, parcel } = building;
	const owner = encodeKey([planId, parcel.id, space.id]);
	const solids = space.cells.flatMap((cell, i) => {
		const { fromStorey, toStorey } = house.cells[i];
		if (toStorey <= fromStorey) return [];
		return [
			{
				id: encodeKey([owner, cell.id]),
				outline: cell.quad,
				bottom: fromStorey === 0 ? groundZ : space.storeyElevationsM[fromStorey],
				top: space.storeyElevationsM[toStorey]
			}
		];
	});
	return { building, owner, solids };
}
