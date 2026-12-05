import { spanStudyDefaults as defaults } from '../../../config/module-study';
import { bounds, type Vec2 } from '../../core/geometry';
import type { NodeExecutionContext } from '../../core/dataflow';
import { readLoopCenter } from '../../domain/address-space';
import {
	bodyPlacementDefaults,
	fitModuleBody,
	readModuleBodies,
	type BodyFrameParameters,
	type BodyPlacementParameters,
	type Occupancy
} from '../../domain/module-body';
import { spanReach, spanStock } from '../../domain/module-connection';
import { TerrainGrid } from '../../domain/terrain-grid';
import { addressSpaceOp, type AddressSpaceParameters } from './address-space';
import type { PlanInput } from '../architecture-site';
import { seededStudyOp, studyDraw } from './study-recipe';
const version = '3';
const drawVersion = '1';
export const spanModes = ['off', 'deck', 'tube', 'stair'] as const;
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
// Grid addresses. The extra wing may occupy either of two vacant bays.
const left = [1, 2] as const;
const right = [2, 2] as const;
const blockedWest = [0, 2] as const;
const blocker = [1, 2] as const;
const wingBays = [
	[1, 3],
	[2, 3]
] as const;
const farEdge = [3, 3] as const;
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

/** The pair stands as far apart as the reach allows, so the bridge follows the reach control
 * (#300), but never closer than two turned volumes can stand. */
function readSpanGap(reach: number) {
	return Math.max(defaults.spanStudyMinGapM, reach * defaults.spanStudyReachShare);
}

function readLayout(params: SpanStudyParams, context: NodeExecutionContext) {
	const seed = context.runKey.seed;
	const { mode = defaultSpanMode, blocked = false } = params;
	const reach = params.maxSpanM ?? readDefaultReach(blocked);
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
	const placed = readModuleBodies(site, occupancy).map((body) => {
		const id = body.id;
		const yawRad = range('frame yaw', id, defaults.spanStudyYawRange);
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
			...bodyPlacementDefaults,
			body: id,
			frame: id,
			fill
		};
		const local = fitModuleBody(body, { ...placement, frame: 'world' });
		const extent = bounds(local.patches.flatMap(({ inset }) => inset));
		if (!extent) throw new RangeError(`Missing study body ${id}`);
		const pivotM = readLoopCenter([extent.min, extent.max]);
		const halfSizeX = half * (extent.max[0] - extent.min[0]);
		const gap = blocked ? defaults.spanStudyBlockedGapM : readSpanGap(reach);
		const spacing = blocked ? pitch + pitch : pitch;
		const dx =
			id === 'blocker' || id === 'wing' ? datum : side * (halfSizeX + half * (gap - spacing));
		const dy = id === 'blocker' ? datum : range('y shift', id, defaults.spanStudyShiftRangeM);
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
	version,
	[defaults, spanReach, spanStock],
	readLayout
);
export { addressSpace as spanAddress };
