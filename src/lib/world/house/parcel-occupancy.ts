import { cityParcelHouseConfig } from '../../../config/city-site';
import { distance, readVertexMean } from '../../core/geometry';
import { createBlockInputs, defineParams, resolveParams } from '../../core/params';
import { Random } from '../../core/random';
import {
	cellAreaM2,
	cellCenter,
	fineCellWidth,
	hasCourtAccess,
	hasFrontage,
	measureFrontageDistance,
	readBoundaryDepth,
	readCellComponents,
	readCellHops,
	readFrontageSegments,
	readStoreyElevation,
	type CellSpace,
	type FineCell
} from '../../domain/cell-space';
import { houseDressStyles, readHouseScale } from '../../domain/house-dress';
import type { HouseDocument, StyleId } from './contract';

const { height, width, complexity } = createBlockInputs();
export const parcelHouseParams = defineParams({
	height: { ...height, label: 'Nominal height' },
	width: { ...width, label: 'Frontage reach' },
	complexity
});

const groundStorey = /* Exact arithmetic: the ground is storey zero. */ 0;
const firstUpperStorey = /* Exact arithmetic: one storey clears the ground. */ 1;
const disabled = /* Exact arithmetic: zero disables the term. */ 0;
const config = cityParcelHouseConfig;

const neutral = {
	rearDropRatio: config.parcelRearDropRatio,
	courtStepComplexityRatio: config.parcelCourtStepComplexityRatio,
	courtStepStoreys: config.parcelCourtStepStoreys,
	jitterComplexityRatio: config.parcelJitterComplexityRatio,
	jitterShareRatio: config.parcelJitterShareRatio,
	jitterStoreys: /* Exact arithmetic: a neutral cell rises or falls by one storey. */ 1,
	groundOpenRatio: disabled,
	largeCourt: false
};

type OccupancyStyle = Readonly<{
	rearDropRatio: number;
	courtStepComplexityRatio: number;
	courtStepStoreys: number;
	jitterComplexityRatio: number;
	jitterShareRatio: number;
	jitterStoreys: number;
	groundOpenRatio: number;
	largeCourt: boolean;
}>;

const styles: Readonly<Record<StyleId, OccupancyStyle>> = {
	neutral,
	memphis: {
		...neutral,
		rearDropRatio: config.parcelMemphisRearDropRatio,
		courtStepStoreys: disabled,
		jitterComplexityRatio: disabled,
		jitterShareRatio: config.parcelMemphisJitterShareRatio,
		jitterStoreys: config.parcelMemphisJitterStoreys
	},
	archigram: {
		...neutral,
		rearDropRatio: disabled,
		courtStepStoreys: disabled,
		jitterComplexityRatio: disabled,
		jitterShareRatio: config.parcelArchigramJitterShareRatio,
		groundOpenRatio: config.parcelArchigramGroundOpenRatio
	},
	organic: {
		...neutral,
		rearDropRatio: config.parcelOrganicRearDropRatio,
		courtStepComplexityRatio: disabled,
		jitterShareRatio: config.parcelOrganicJitterShareRatio,
		largeCourt: true
	}
};

/** Rounds the height in meters to a storey boundary, with ties rounding up. */
function storeysAtHeight(space: CellSpace, heightM: number): number {
	if (space.storeyHeightM !== undefined) return Math.round(heightM / space.storeyHeightM);
	const target = space.baseZ + heightM;
	for (let index = 1; index <= space.storeyCount; index++) {
		const bottom = readStoreyElevation(space, index - 1);
		const top = readStoreyElevation(space, index);
		if (target < bottom + (top - bottom) / 2) return index - 1;
	}
	return space.storeyCount;
}

function variedHeight(
	id: string,
	top: number,
	rear: number,
	facesCourt: boolean,
	random: Random,
	complexity: number,
	rule: OccupancyStyle
) {
	let storeys = top - Math.round(complexity * rule.rearDropRatio * rear * (top - 1));
	if (facesCourt && complexity >= rule.courtStepComplexityRatio) storeys -= rule.courtStepStoreys;
	if (complexity >= rule.jitterComplexityRatio) {
		const stream = random.derive(id);
		const draw = stream.number();
		const step = 1 + Math.floor(stream.number() * rule.jitterStoreys);
		const share = complexity * rule.jitterShareRatio;
		if (draw < share) storeys += (draw < share / 2 ? -1 : 1) * step;
	}
	return Math.max(1, Math.min(top, storeys));
}

/** The shortest frontage route to one court, with frontage-centre and cell-ID tie breakers. */
function entrancePath(
	space: CellSpace,
	court: readonly string[],
	segments: ReturnType<typeof readFrontageSegments>
) {
	const hops = readCellHops(space, court);
	const centre = readVertexMean(
		segments.map(([[ax, ay], [bx, by]]) => [(ax + bx) / 2, (ay + by) / 2])
	);
	const rank = (cell: FineCell) => [
		hops.get(cell.id) ?? Infinity,
		distance(cellCenter(cell), centre)
	];
	const [start] = space.cells.filter(hasFrontage).sort((a, b) => {
		const [ha, da] = rank(a);
		const [hb, db] = rank(b);
		return ha - hb || da - db || (a.id < b.id ? -1 : 1);
	});
	const byId = new Map(space.cells.map((cell) => [cell.id, cell]));
	const path: string[] = [];
	let current: FineCell | undefined = start;
	while (current) {
		const remaining = hops.get(current.id);
		if (!remaining) break;
		path.push(current.id);
		const [next] = current.sides
			.map(({ neighbour }) => neighbour)
			.filter((id): id is string => id !== null && hops.get(id) === remaining - 1)
			.sort();
		current = byId.get(next);
	}
	return path;
}

/** Plans occupied intervals in cell order for a registered courtyard house (FORM-1, FORM-2).
 * The height and frontage reach use the asset's metric input schema. Full-profile stock uses the
 * site's roof datum and unlimited reach. Own courts and ground passages retain their seeded runs
 * for prism numbering and addressed edits. The caller supplies a cell space with frontage. */
export function planHouseOccupancy(
	space: CellSpace,
	document: HouseDocument,
	fillProfile: boolean
) {
	const { height, width, complexity } = resolveParams(parcelHouseParams, document.inputs);
	const random = Random.create({ seed: document.seed });
	const rule = styles[document.style];
	const scale = readHouseScale(space.cells.reduce((sum, cell) => sum + cellAreaM2(cell), 0));
	const segments = readFrontageSegments(space);
	const keepCourt = !hasCourtAccess(space) && (scale !== 'large' || rule.largeCourt);
	const depth = readBoundaryDepth(space);
	const deepest = Math.max(...depth.values());
	const court = new Set(
		space.cells
			.filter(({ id }) => keepCourt && deepest > 0 && depth.get(id) === deepest)
			.map(({ id }) => id)
	);
	const spans = space.cells.map((cell) => measureFrontageDistance(cell, segments));
	const farthest = Math.max(...spans);
	const reach = fillProfile || scale === 'large' ? Infinity : width;
	const hasRoofFigure = houseDressStyles[document.style].roles.core.large.roof.some(
		(kind) => kind !== 'flat'
	);
	const cap =
		!fillProfile && scale === 'large'
			? Math.max(
					1,
					Math.min(config.parcelLargeHouseStoreys, space.storeyCount - Number(hasRoofFigure))
				)
			: space.storeyCount;
	const top = fillProfile ? cap : Math.max(1, Math.min(cap, storeysAtHeight(space, height)));
	const front =
		!fillProfile && scale === 'calm'
			? Math.max(
					1,
					top -
						Math.floor(random.derive('eaves').number() * (config.parcelEavesToleranceStoreys + 1))
				)
			: top;
	const paths = readCellComponents(space, court)
		.map((group) => entrancePath(space, group, segments))
		.filter((path) => path.length);
	const passage = new Set(paths.flat());
	const minimumWidthM = space.houseRules?.minimumWidthM ?? 0;
	const runs = space.cells.map((cell, index) => {
		const { id } = cell;
		const frontage = hasFrontage(cell);
		const span = spans[index];
		if (
			court.has(id) ||
			(!frontage && span > reach) ||
			(minimumWidthM > 0 && fineCellWidth(cell) < minimumWidthM)
		)
			return { fromStorey: groundStorey, toStorey: groundStorey };
		const facesCourt = cell.sides.some(
			({ neighbour }) => neighbour !== null && court.has(neighbour)
		);
		const rear = farthest > 0 ? span / farthest : 0;
		const toStorey =
			((fillProfile || scale === 'calm') && frontage) || scale === 'large'
				? front
				: Math.min(front, variedHeight(id, top, rear, facesCourt, random, complexity, rule));
		if (passage.has(id) && toStorey === firstUpperStorey)
			return { fromStorey: groundStorey, toStorey: groundStorey };
		const openGround =
			toStorey > firstUpperStorey &&
			(passage.has(id) || random.derive(`${id}/ground`).number() < rule.groundOpenRatio);
		return { fromStorey: openGround ? firstUpperStorey : groundStorey, toStorey };
	});

	if (!space.houseRules?.requireConnectedEntrance) return { runs, paths, court };
	const built = space.cells.filter((_, index) => runs[index].toStorey > groundStorey);
	const reachable = readCellHops(
		space,
		built.map(({ id }) => id)
	);
	const entry = paths[0]?.[0];
	const connected =
		entry === undefined
			? space.cells.some((cell) => hasFrontage(cell) && reachable.has(cell.id))
			: reachable.has(entry);
	return {
		runs: connected ? runs : runs.map(() => ({ fromStorey: groundStorey, toStorey: groundStorey })),
		paths,
		court
	};
}
