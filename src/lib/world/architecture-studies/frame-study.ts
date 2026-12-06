import { frameStudyDefaults as defaults } from '../../../config/module-study';
import type { Vec2, Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import { encodeKey } from '../../core/ref';
import {
	bodyFrameRanges,
	worldBodyFrame,
	type BodyFrameParameters,
	type Occupancy
} from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import {
	addressSpaceOp,
	readPolarOffset,
	readTwistYaw,
	type AddressSpaceParameters
} from '../architecture-graph';
import type { PlanInput } from '../architecture-site';
import { seededStudyOp, studyPlacementDefaults } from './study-recipe';
import type { NodeExecutionContext } from '../../core/dataflow';
const radians = /* Exact arithmetic: radians in one degree. */ Math.PI / 180;
const datum = /* Exact arithmetic: flat site datum in metres. */ 0;
const one = /* Exact arithmetic: lowest storey count and inclusive integer range increment. */ 1;
const two = /* Exact arithmetic: converts a centred unit interval to a signed unit interval. */ 2;
const siteId = 'local-frame-ensemble';
const version = '1';
const ruleId = 'ensemble-frames';
const layout = /* Exact arithmetic: grid indices along a U, separated by one empty bay. */ [
	[1, 1],
	[3, 1],
	[5, 1],
	[5, 3],
	[3, 3]
] as const;
const {
	frameStudyCellM: cellM,
	frameStudyStoreyM: storeyM,
	frameStudyMaxStoreys: levels
} = defaults;
const length = (Math.max(...layout.map(([x]) => x)) + two) * cellM;
const width = (Math.max(...layout.map(([, y]) => y)) + two) * cellM;
const outline: readonly Vec2[] = [
	[datum, datum],
	[length, datum],
	[length, width],
	[datum, width]
];
const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: datum, levelHeightM: storeyM }
};

export const frameStudyRules = ['individual', 'zero', 'maximum', 'polar', 'twist'] as const;
export type FrameStudyRule = (typeof frameStudyRules)[number];
export type FrameStudyParams = Readonly<{ rule: FrameStudyRule }>;
type Choice = Readonly<{ id: string; yawRad: number; offsetM: Vec3; storeys: number }>;

function readChoices({ rule }: FrameStudyParams, { deriveRandom }: NodeExecutionContext) {
	const draw = (field: string, subject: string, min: number, max: number, integer = false) =>
		deriveRandom(encodeKey([version, field, subject])).number({ min, max, integer });
	const count = draw(
		'volume count',
		siteId,
		defaults.frameStudyMinVolumes,
		defaults.frameStudyMaxVolumes + one,
		true
	);
	const phase = rule === 'twist' ? draw('twist phase', siteId, -one, one) : datum;
	const choices = layout.slice(0, count).map((_, index): Choice => {
		const id = encodeKey([ruleId, 'volume', String(index)]);
		const axis = index / (count - one);
		const sign = index % two === datum ? one : -one;
		const storeys = draw('storeys', id, defaults.frameStudyMinStoreys, levels + one, true);
		const shifted: Vec3 = [defaults.frameStudyOffsetM, defaults.frameStudyOffsetM, datum];
		switch (rule) {
			case 'zero':
				return { id, storeys, yawRad: datum, offsetM: shifted };
			case 'maximum':
				return {
					id,
					storeys,
					yawRad: sign * bodyFrameRanges.yawDeg.max * radians,
					offsetM: shifted
				};
			case 'polar': {
				const angle =
					draw(
						'polar angle',
						id,
						-defaults.frameStudyPolarSweepDeg / two,
						defaults.frameStudyPolarSweepDeg / two
					) * radians;
				const radius = defaults.frameStudyPolarRadiusM;
				return {
					id,
					storeys,
					yawRad: angle / two,
					offsetM: readPolarOffset(radius, angle)
				};
			}
			case 'twist':
				return {
					id,
					storeys,
					offsetM: shifted,
					yawRad: readTwistYaw(axis, defaults.frameStudyTwistDeg, phase / (two * count)) * radians
				};
			case 'individual':
				return {
					id,
					storeys,
					offsetM: shifted,
					yawRad:
						sign *
						draw('frame yaw', id, defaults.frameStudyMinYawDeg, defaults.frameStudyMaxYawDeg) *
						radians
				};
		}
	});
	return choices;
}

function readPlan(seed: number) {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: cellM },
		site: {
			origin: [datum, datum],
			bearing: datum,
			outline
		},
		heightAt: () => datum
	});
	const plan: PlanInput = {
		kind: 'carrier',
		grid,
		levels,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
	};
	return plan;
}

export const frameRecipe = seededStudyOp(
	ruleId,
	'2',
	defaults,
	(params: FrameStudyParams, context) => {
		const seed = context.runKey.seed;
		const choices = readChoices(params, context);
		const plan = readPlan(seed);
		const addressed = addressSpaceOp.run(plan, addressSpace);
		if (!addressed.ok) throw new RangeError(addressed.message);
		const parcel = {
			id: siteId,
			corners: outline.map((position, index) => ({
				id: encodeKey([siteId, 'corner', String(index)]),
				position
			})),
			frontage: [],
			baseZ: datum,
			storeyCount: levels,
			storeyHeightM: storeyM
		};
		const assigned = new Map(choices.map((choice, index) => [layout[index].toString(), choice]));
		const occupancy: Occupancy = new Map(
			addressed.value.space.cells.flatMap((cell) => {
				const center = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
				const choice = assigned.get(
					[Math.floor(center[0] / cellM), Math.floor(center[1] / cellM)].toString()
				);
				return choice && cell.level < choice.storeys ? [[cell.id, choice.id]] : [];
			})
		);
		const frames: BodyFrameParameters[] = choices.map(({ id, yawRad, offsetM }, index) => {
			const [x, y] = layout[index];
			return {
				frame: encodeKey([ruleId, 'frame', id]),
				parent: worldBodyFrame.frame,
				pivotM: [(x + one / two) * cellM, (y + one / two) * cellM, datum],
				offsetM,
				yawRad
			};
		});
		const bodyPlacements = frames.map(({ frame }, i) => ({
			...studyPlacementDefaults,
			body: choices[i].id,
			frame
		}));
		return {
			plan,
			occupancy,
			layout: { frames, placements: bodyPlacements },
			choices,
			displayParcels: [parcel]
		};
	}
);
export { addressSpace as frameAddress, levels as frameLevels, storeyM as frameStoreyM };
