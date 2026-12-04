import { readVertexMean, type Vec2 } from '../../core/geometry';
import { columnRoof, type CityColumn } from '../../domain/city-volume';
import {
	createStraightLevelTransitLine,
	type RailAnchor,
	type RailCorridor,
	type RailObstacle,
	type StraightLevelRailSurvey
} from '../../domain/transit-line';
import { cityWindow, type CityGrid, type CitySite } from '../city-site';
import { defaults } from '../../../config/city-movement';
import { columnClearance, occupiedClearance } from './clearance';
import { stairSurvey } from './stairs';
import { raised, stationDockClear } from './links';
import type { groundSurvey } from './ground';

/** Caller-selected rail survey origin, station catchment centres and terrain upper bounds. */
export type CityRailOptions = Readonly<{
	center: Vec2;
	catchments: readonly { id: string; center: Vec2 }[];
	readSpanUpperM: StraightLevelRailSurvey['readSpanUpperM'];
	/** Survey low corridors across the occupied window instead of the regional alignment. */
	local?: boolean;
}>;

export function readRailGround(site: CitySite, x: number, y: number) {
	const sample = site.sampleGround(x, y);
	// City terrain uses positive infinity on dry ground to mean there is no nearby water.
	const dryClearanceM =
		sample.waterKind === null && sample.waterClearance === Infinity
			? Number.MAX_VALUE
			: sample.waterClearance;
	if (
		!Number.isFinite(sample.height) ||
		!Number.isFinite(dryClearanceM) ||
		(sample.waterKind !== null && !Number.isFinite(sample.waterHeight))
	)
		throw new RangeError(`Expected finite rail terrain at (${x}, ${y})`);
	return {
		heightM:
			sample.waterKind === null ? sample.height : Math.max(sample.height, sample.waterHeight),
		dryClearanceM
	};
}

function localCorridors(
	site: CitySite,
	layout: CityGrid,
	columns: readonly CityColumn[],
	ground: ReturnType<typeof groundSurvey>
): RailCorridor[] {
	const { origin, bearing, length, width } = cityWindow(site, layout.grid);
	const window = Math.min(length, width);
	const halfLengths = [defaults.localRailWindowShare, defaults.localRailShortWindowShare].map(
		(share) => (window * share) / 2
	);
	const centers = columns.map(({ corners, levels }) => ({
		point: readVertexMean(corners.map(({ position }) => position)),
		levels
	}));
	const lines: { corridor: RailCorridor; balance: number }[] = [];
	function add([x, y]: Vec2, u: number, v: number) {
		const chainage = centers.map(({ point: [px, py], levels }) => ({
			along: (px - x) * u + (py - y) * v,
			side: (py - y) * u - (px - x) * v,
			levels
		}));
		for (const half of halfLengths) {
			let left = 0;
			let right = 0;
			for (const { along, side, levels } of chainage) {
				if (Math.abs(along) > half) continue;
				if (side < 0) left += levels;
				else right += levels;
			}
			lines.push({
				corridor: [
					[x - u * half, y - v * half],
					[x + u * half, y + v * half]
				],
				balance: Math.min(left, right)
			});
		}
	}

	for (const {
		nodeIds: [first, last]
	} of ground.edges) {
		const a = ground.nodes.get(first);
		const b = ground.nodes.get(last);
		if (!a || !b) continue;
		const [x, y] = a.position;
		const [u, v] = b.position;
		const run = Math.hypot(u - x, v - y);
		if (run > 0) add([(x + u) / 2, (y + v) / 2], (u - x) / run, (v - y) / run);
	}
	for (
		let offset = 0;
		offset <= window / /* Exact arithmetic: sample one quarter of the window to each side. */ 4;
		offset += defaults.localRailCorridorStepM
	) {
		for (let i = 0; i < defaults.localRailHeadingCount; i++) {
			const angle = bearing + (i * Math.PI) / defaults.localRailHeadingCount;
			const u = Math.cos(angle);
			const v = Math.sin(angle);
			for (const delta of offset === 0 ? [offset] : [offset, -offset]) {
				add([origin[0] - v * delta, origin[1] + u * delta], u, v);
			}
		}
	}
	return lines.sort((a, b) => b.balance - a.balance).map(({ corridor }) => corridor);
}

export function cityRail(
	site: CitySite,
	layout: CityGrid,
	ground: ReturnType<typeof groundSurvey>,
	columns: readonly CityColumn[],
	options: CityRailOptions,
	levelHeightM: number,
	buildingSolids?: readonly RailObstacle[]
) {
	const { bearing } = site.frame;
	const u = Math.cos(bearing);
	const v = Math.sin(bearing);
	const [x, y] = site.origin;
	const at = (along: number, across: number): Vec2 => [
		x + u * along - v * across,
		y + v * along + u * across
	];
	const getAlong = ([wx, wy]: Vec2) => (wx - x) * u + (wy - y) * v;
	const getAcross = ([wx, wy]: Vec2) => (wy - y) * u - (wx - x) * v;
	const across = getAcross(options.center);
	const half = defaults.railHalfLengthM;
	const corridors: RailCorridor[] = options.local
		? localCorridors(site, layout, columns, ground)
		: [];
	for (let i = 0; !options.local && i <= defaults.railCorridorCount; i++) {
		const offset = i * defaults.railCorridorStepM;
		corridors.push([at(-half, across + offset), at(half, across + offset)]);
		if (i) corridors.push([at(-half, across - offset), at(half, across - offset)]);
	}
	const occupied = new Set(columns.map(({ planCellId }) => planCellId));
	const boundary = new Set(
		ground.edges
			.filter(({ cellIds }) => cellIds.length === 1 || cellIds.some((id) => !occupied.has(id)))
			.flatMap(({ nodeIds }) => nodeIds)
	);
	const approaches: RailAnchor[] = [...ground.nodes]
		.filter(([id]) => options.local || boundary.has(id))
		.map(
			([
				,
				{
					id,
					position: [wx, wy]
				}
			]) => ({ id, point: [wx, wy] })
		);

	const catchments = options.catchments.map(({ id, center }) => {
		const target = getAlong(center);
		return {
			id,
			approaches: approaches.filter(
				({ point }) => Math.abs(getAlong(point) - target) <= defaults.railCatchmentHalfWidthM
			)
		};
	});
	const obstacles =
		buildingSolids ??
		columns.map((column) => ({
			outline: column.corners.map(({ position: [wx, wy] }): Vec2 => [wx, wy]),
			topM: columnRoof(column, layout.datumZ, levelHeightM)
		}));
	const anchorNodes = new Map(
		[...layout.plan.vertices, ...layout.grid.vertices].map((node) => [node.id, node])
	);
	let alongMin = Infinity;
	let alongMax = -Infinity;
	let acrossMin = Infinity;
	let acrossMax = -Infinity;
	for (const { outline } of obstacles)
		for (const point of outline) {
			const along = getAlong(point);
			const across = getAcross(point);
			alongMin = Math.min(alongMin, along);
			alongMax = Math.max(alongMax, along);
			acrossMin = Math.min(acrossMin, across);
			acrossMax = Math.max(acrossMax, across);
		}
	const clear = buildingSolids
		? occupiedClearance(() => buildingSolids)
		: columnClearance(columns, layout.datumZ, levelHeightM);
	const stair = stairSurvey(site, ground.clear, clear);
	const nodes = new Map([...ground.nodes.values()].map((node) => [node.id, node]));
	const access = new Map<string, boolean>();
	return createStraightLevelTransitLine({
		readSpanUpperM: options.readSpanUpperM,
		acceptsApproach({ id }, platform) {
			const z = platform[2];
			const key = buildingSolids ? JSON.stringify([id, ...platform]) : id + '/' + z;
			const cached = access.get(key);
			if (cached !== undefined) return cached;
			const node = nodes.get(id);
			if (!node) return false;
			const level = Math.round((z - layout.datumZ) / levelHeightM);
			const top = raised(node, level, z);
			const destination = { ...top, id: 'rail-platform', position: platform };
			const usable =
				Boolean(stair(id, node, top)) &&
				(buildingSolids === undefined ||
					stationDockClear(top, destination, site, options.readSpanUpperM, clear));
			access.set(key, usable);
			return usable;
		},
		corridors,
		...(options.local && {
			constraints: {
				maximumViaductRiseM: defaults.localRailMaximumRiseM,
				maximumUnsupportedSpanM: defaults.localRailMaximumSpanM
			}
		}),
		readGround: (wx, wy) => readRailGround(site, wx, wy),
		anchors: (options.local ? [] : [...anchorNodes.values()]).map(
			({ id, position: [wx, wy] }): RailAnchor => ({
				id,
				point: [wx, wy]
			})
		),
		requiresAnchor(point) {
			const a = getAlong(point);
			const b = getAcross(point);
			return !options.local && a >= alongMin && a <= alongMax && b >= acrossMin && b <= acrossMax;
		},
		obstacles,
		catchments,
		dockReachM: options.local ? defaults.localRailDockReachM : defaults.railDockReachM,
		levels: { datumM: layout.datumZ, spacingM: levelHeightM }
	});
}
