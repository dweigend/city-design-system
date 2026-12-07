import { spanStudyDefaults as defaults, spanStudyLayout } from '../../../config/module-study';
import { bounds, type Vec2 } from '../../core/geometry';
import type { NodeExecutionContext } from '../../core/dataflow';
import { readLoopCenter } from '../../domain/address-space';
import {
	fitModuleBody,
	readModuleBodies,
	type BodyFrameParameters,
	type BodyPlacementParameters,
	type Occupancy
} from '../../domain/module-body';
import {
	spanReach,
	spanStock,
	spanModes as physicalSpanModes
} from '../../domain/module-connection';
import { TerrainGrid } from '../../domain/terrain-grid';
import { addressSpaceOp, type AddressSpaceParameters } from '../architecture-graph';
import type { PlanInput } from '../architecture-site';
import { seededStudyOp, studyDraw, studyPlacementDefaults } from './study-recipe';
const drawVersion = '1';
export const spanModes = ['off', ...physicalSpanModes] as const;
/** The study opens on a visible deck, so its operation shows at first sight (#267). */
export const defaultSpanMode = 'deck' satisfies (typeof spanModes)[number];
export type SpanStudyParams = Readonly<{
	mode?: (typeof spanModes)[number];
	maxSpanM?: number;
	blocked?: boolean;
}>;

const cellM = defaults.spanStudyCellM;
const datum = /* Exact arithmetic: origin of the level site. */ 0;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const siteId = 'span-site';
const { left, right, blockedWest, blocker, wingBays, farEdge } = spanStudyLayout;
const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: datum, levelHeightM: cellM }
};

function planAt(seed: number, pitch: number): PlanInput {
	const width = (farEdge[0] + 1) * pitch;
	const outline: readonly Vec2[] = [
		[datum, datum],
		[width, datum],
		[width, width],
		[datum, width]
	];
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: pitch },
		site: { origin: [datum, datum], bearing: datum, outline },
		heightAt: () => datum
	});
	return {
		kind: 'carrier',
		grid,
		levels: /* Exact arithmetic: one addressed storey. */ 1,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
	};
}

/** The reach the study opens with. The blocked fixture keeps its fixed run past the blocker bay,
 * so it opens on the stock reach. */
export function readDefaultReach(blocked = false) {
	return blocked ? spanReach.default : defaults.spanStudyReachDefaultM;
}

const stepsPerMetre = 1 / spanReach.step;
const minimumReach =
	Math.ceil((defaults.spanStudyMinGapM / defaults.spanStudyReachShare) * stepsPerMetre) /
	stepsPerMetre;

/** Reach control for the open ensemble, whose turned wings need a minimum gap. */
export const spanStudyReach = { ...spanReach, min: minimumReach, default: readDefaultReach() };

/** Applies the open ensemble's minimum reach to older documents and URL choices. */
export function readSpanStudyReach(reach: number | undefined, blocked: boolean): number {
	const value = reach ?? readDefaultReach(blocked);
	if (!Number.isFinite(value) || value < spanReach.min || value > spanReach.max)
		throw new RangeError('Span outside reach');
	return blocked ? value : Math.max(spanStudyReach.min, value);
}

/** The pair stands as far apart as the reach allows, so the bridge follows the reach control
 * (#300), but never closer than two turned volumes can stand. */
function readSpanGap(reach: number) {
	return Math.max(defaults.spanStudyMinGapM, reach * defaults.spanStudyReachShare);
}

function readSpanSpacing(reach: number, pitch: number, blocked: boolean) {
	const fullPose = /* Exact arithmetic: preserve the entire seeded pose. */ 1;
	if (blocked)
		return { compact: fullPose, gap: defaults.spanStudyBlockedGapM, spacing: pitch + pitch };
	return {
		compact: Math.min(fullPose, (reach - minimumReach) / (readDefaultReach() - minimumReach)),
		gap: readSpanGap(reach),
		spacing: pitch
	};
}

function readLayout(params: SpanStudyParams, context: NodeExecutionContext) {
	const seed = context.runKey.seed;
	const { mode = defaultSpanMode, blocked = false } = params;
	const reach = readSpanStudyReach(params.maxSpanM, blocked);
	const draw = (field: string, subject = siteId) => studyDraw(context, drawVersion, field, subject);
	const wing = draw('extra wing').number() < defaults.spanStudyOptionalBodyChance;
	const records = new Map([
		[(blocked ? blockedWest : left).join(), 'west'],
		[right.join(), 'east']
	]);
	if (wing) records.set(draw('wing bay').sample(wingBays)[0].join(), 'wing');
	if (blocked) records.set(blocker.join(), 'blocker');
	const pitch = blocked ? defaults.spanStudyBlockedCellM : cellM;
	const plan = planAt(seed, pitch);
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = { ...addressed.value, rights: [[siteId]] };
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
			const [x, y] = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
			const id = records.get([Math.floor(x / pitch), Math.floor(y / pitch)].join());
			return id ? [[cell.id, id]] : [];
		})
	);
	const range = (field: string, id: string, [min, max]: readonly number[]) =>
		draw(field, id).number({ min, max });
	const height = range('main height', siteId, defaults.spanStudyHeightRange);
	// The shortest arrangement aligns the selected landing ports. Blend back to the full seeded
	// pose by the default reach, where the wings have room to turn and slide independently.
	const { compact, gap, spacing } = readSpanSpacing(reach, pitch, blocked);
	const variationByWing = new Map([
		['west', compact],
		['east', compact]
	]);
	const placed = readModuleBodies(site, occupancy).map((body) => {
		const id = body.id;
		const variation = variationByWing.get(id) ?? 1;
		const yawRad = range('frame yaw', id, defaults.spanStudyYawRange) * variation;
		const side = id === 'west' ? -1 : 1;
		const fill =
			id === 'blocker'
				? defaults.spanStudyBlockFill
				: ([
						range('fill', id, defaults.spanStudyFillRange),
						range('fill', id, defaults.spanStudyFillRange),
						id === 'east' && mode === 'stair'
							? height - defaults.spanStudyStairRiseM / (cellM * half)
							: height
					] as const);
		const placement: BodyPlacementParameters = {
			...studyPlacementDefaults,
			body: id,
			frame: id,
			fill
		};
		const local = fitModuleBody(body, { ...placement, frame: 'world' });
		const extent = bounds(local.patches.flatMap(({ inset }) => inset));
		if (!extent) throw new RangeError(`Missing study body ${id}`);
		const pivotM = readLoopCenter([extent.min, extent.max]);
		const halfSizeX = half * (extent.max[0] - extent.min[0]);
		const dx =
			id === 'blocker' || id === 'wing' ? datum : side * (halfSizeX + half * (gap - spacing));
		const dy =
			id === 'blocker' ? datum : range('y shift', id, defaults.spanStudyShiftRangeM) * variation;
		const frame: BodyFrameParameters = {
			frame: id,
			parent: 'world',
			pivotM,
			offsetM: [dx, dy, datum - extent.min[2]],
			yawRad
		};
		return {
			frame,
			placement,
			landingM: datum + (extent.max[2] - extent.min[2]) * half - spanStock.landingLiftM
		};
	});
	const spanSettings = { mode, maxSpanM: reach };
	return {
		plan,
		occupancy,
		spanSettings,
		layout: {
			frames: placed.map(({ frame }) => frame),
			placements: placed.map(({ placement }) => placement),
			datums: placed
				.filter(({ placement }) => placement.body === 'west' || placement.body === 'east')
				.map(({ placement, landingM }, level) => ({
					body: placement.body,
					level,
					elevationM: landingM
				}))
		},
		choices: { wing, ...spanSettings, blocked }
	};
}

export const spanRecipe = seededStudyOp(
	'span-ensemble',
	'5',
	[defaults, spanReach, spanStock],
	readLayout
);
export { addressSpace as spanAddress };
