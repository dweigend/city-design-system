import { frameStudyDefaults as defaults } from '../../../config/module-study';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphDoc,
	type Op
} from '../../../lib/core/dataflow';
import type { Vec2, Vec3 } from '../../../lib/core/geometry';
import { readLoopCenter } from '../../../lib/domain/address-space';
import { encodeKey } from '../../../lib/core/ref';
import {
	bodyFrameRanges,
	bodyPlacementDefaults,
	worldBodyFrame,
	type BodyFrameParameters,
	type ModuleBody,
	type Occupancy
} from '../../../lib/domain/module-body';
import { type ConnectionSpec } from '../../../lib/domain/module-connection';
import type { GravityResult } from '../../../lib/domain/structure';
import { TerrainGrid } from '../../../lib/domain/terrain-grid';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type AddressSpaceParameters,
	type BearResult,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
import type { ConnectionLayout } from '../../../lib/world/architecture-connections';
import type { PlanInput } from '../../../lib/world/architecture-site';
import { readStudySite } from './study-site';
import type { AcceptanceInput } from '../../../lib/world/variant-acceptance';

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

const recipeOp = {
	id: ruleId,
	version,
	ports: { inputs: [], outputs: ['choices'] },
	run: () => ({ ok: false, code: 'missing-seed', message: 'Ensemble requires its graph seed' }),
	runWithContext(_, { rule }, { deriveRandom }) {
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
						offsetM: [radius * Math.cos(angle), radius * Math.sin(angle), datum]
					};
				}
				case 'twist':
					return {
						id,
						storeys,
						offsetM: shifted,
						yawRad:
							(axis - one / two + phase / (two * count)) * defaults.frameStudyTwistDeg * radians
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
		return { ok: true, value: choices };
	}
} satisfies Op<undefined, readonly Choice[], FrameStudyParams>;
const recipe = createGraphEvaluator(createOpRegistry([recipeOp]));

function readChoices(seed: number, params: FrameStudyParams) {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: ruleId, op: ruleId, params }],
		edges: [],
		outputs: { choices: { node: ruleId, port: 'choices' } }
	};
	const result = recipe.evaluateGraph(doc, { seed });
	if (!result.ok) throw new RangeError(result.message);
	return result.value.outputs.choices as readonly Choice[];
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

/** One seeded ensemble through the same address, placement, connection and bearing graph as the sandbox. */
export function readFrameStudy(seed: number, params: FrameStudyParams) {
	const choices = readChoices(seed, params);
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
	const site = readStudySite(
		{ ...addressed.value, parcels: [parcel] },
		plan,
		addressSpace.lattice,
		[[siteId]]
	);
	const assigned = new Map(choices.map((choice, index) => [layout[index].toString(), choice]));
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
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
		...bodyPlacementDefaults,
		body: choices[i].id,
		frame
	}));
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyFrames: frames,
		bodyPlacements,
		suggestions: true,
		system: 'stack'
	});
	const revision = {
		recipe: JSON.stringify([ruleId, version, seed, params, choices]),
		config: JSON.stringify([defaults, bodyFrameRanges, bodyPlacementDefaults])
	};
	const result = readArchitectureGraph(doc, {
		seed,
		inputs: {
			plan: { value: plan, revision: revision.recipe },
			occupancy: { value: occupancy, revision: revision.recipe },
			placed: { value: [] satisfies readonly ConnectionSpec[], revision: 'empty' }
		}
	});
	if (!result.ok) throw new RangeError(result.message);
	const { outputs, nodes } = result.value;
	const geometry = outputs.geometry as BodyModelGeometry;
	const bodies = outputs.bodies as readonly ModuleBody[];
	const gravity = outputs.gravity as GravityResult;
	const bearing = nodes.bear as BearResult;
	const { connections } = nodes.connect as ConnectionLayout;
	return {
		site,
		occupancy,
		geometry,
		bodies,
		bearing,
		gravity,
		connections,
		choices,
		frames,
		revision
	};
}

export function generate(seed: number, params: FrameStudyParams): AcceptanceInput {
	const { geometry, occupancy, bearing, gravity, bodies, connections, choices, frames, revision } =
		readFrameStudy(seed, params);
	for (const [index, { id }] of choices.slice(1).entries()) {
		const previous = choices[index].id;
		if (
			!connections.some(
				({ spec }) =>
					spec.kind === 'gangway' &&
					spec.ends.some(({ module }) => module === id) &&
					spec.ends.some(({ module }) => module === previous)
			)
		)
			throw new RangeError(
				`Missing fitted gangway between volumes ${index + one} and ${index + two}`
			);
	}
	return {
		geometry,
		revision,
		gravity,
		storeysM: Object.fromEntries(
			Array.from({ length: levels + one }, (_, level) => [level, level * storeyM])
		),
		solids: bodies.map(({ id }) => ({
			body: id,
			facesM: geometry.faces.filter(({ parent }) => parent === id).map(({ outerM }) => outerM)
		})),
		frames: frames.map((frame) => ({ ...frame, version: 'body-model/1' })),
		operations: frames.map(({ frame }) => ({ id: frame, kind: 'frame', frame })),
		bear: {
			graph: bearing.graph,
			bodyJoints: Object.fromEntries(
				bodies.map(({ id }) => [
					id,
					[
						...new Set(
							[...occupancy].flatMap(([cell, body]) =>
								body === id ? (bearing.layout.cellJoints.get(cell) ?? []) : []
							)
						)
					]
				])
			),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
