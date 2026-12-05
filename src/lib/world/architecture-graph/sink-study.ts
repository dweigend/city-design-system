import { sinkStudyDefaults as defaults } from '../../../config/module-study';
import type { Vec2, Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readLoopCenter } from '../../domain/address-space';
import {
	bodyPlacementDefaults,
	readModuleBodies,
	type BodyFaceRef,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type ModuleBody,
	type Occupancy
} from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { addressSpaceOp, type AddressSpaceParameters } from './address-space';
import type { PlanInput } from '../architecture-site';
import { seededStudyOp } from './study-recipe';
import type { NodeExecutionContext } from '../../core/dataflow';
const cellM = defaults.sinkStudyCellM;
const datum = /* Exact arithmetic: origin of the level study. */ 0;
const levels = /* Exact arithmetic: ground hosts and one reserved roof level. */ 2;
const siteId = 'insertion-house';
const version = '1';
const recipeId = 'sink-house';
const ranges = (values: readonly [number, number, number]) => ({
	min: values[0],
	default: values[1],
	max: values[2],
	step: defaults.sinkStudyStepM
});

export const sinkRanges = {
	depthM: ranges(defaults.sinkStudyDepthM),
	clearanceM: ranges(defaults.sinkStudyJointM)
};
export type SinkStudyParams = Readonly<{
	depthM?: number;
	clearanceM?: number;
	twoHosts?: boolean;
}>;
type Choices = Readonly<{ depthM: number; clearanceM: number; twoHosts: boolean; count: number }>;

function readChoices(params: SinkStudyParams, { deriveRandom }: NodeExecutionContext): Choices {
	const draw = (field: string) => deriveRandom(encodeKey([version, field, siteId]));
	const { min, max } = sinkRanges.depthM;
	const depthM = params.depthM ?? draw('insertion depth').number({ min, max });
	// The range is half-open: drawings may select one, two or three of the listed guests.
	const exclusive = guests.length + 1;
	const count = draw('guest count').number({ min: 1, max: exclusive, integer: true });
	return {
		depthM,
		clearanceM: params.clearanceM ?? sinkRanges.clearanceM.default,
		twoHosts:
			params.twoHosts ??
			draw('two hosts').number({ min: 0, max: 1 }) < defaults.sinkStudyBridgeChance,
		count
	};
}

const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: datum, levelHeightM: cellM }
};

// Grid addresses in XYZ. Roof guest uses an adjoining reserved cell for the two-host variant.
const hosts = [
	{ id: 'west', cells: [[0, 1, 0]] },
	{ id: 'middle', cells: [[1, 1, 0]] },
	{ id: 'east', cells: [[2, 1, 0]] }
] as const;
const guests = [
	{ id: 'roof-box', cells: [[0, 1, 1]], target: 'west', face: 'roof' },
	{ id: 'wall-box', cells: [[1, 0, 0]], target: 'middle', face: 'wall' },
	{ id: 'roof-studio', cells: [[2, 1, 1]], target: 'east', face: 'roof' }
] as const;
const extension = [0, 2, 1] as const;
const width = hosts.length * cellM;
const outline: readonly Vec2[] = [
	[datum, datum],
	[width, datum],
	[width, width],
	[datum, width]
];

function readPlan(seed: number): PlanInput {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: cellM },
		site: { origin: [datum, datum], bearing: datum, outline },
		heightAt: () => datum
	});
	return {
		kind: 'carrier',
		grid,
		levels,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
	};
}

function readAddresses(
	plan: PlanInput,
	active: readonly (typeof guests)[number][],
	bridge: boolean
) {
	const result = addressSpaceOp.run(plan, addressSpace);
	if (!result.ok) throw new RangeError(result.message);
	const site = { ...result.value, rights: [[siteId]] };
	const ids = new Map<string, string>(
		[...hosts, ...active].flatMap(({ id, cells }) => cells.map((cell) => [cell.join(), id]))
	);
	if (bridge) ids.set(extension.join(), guests[0].id);
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
			const [x, y] = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
			const id = ids.get([Math.floor(x / cellM), Math.floor(y / cellM), cell.level].join());
			return id ? [[cell.id, id]] : [];
		})
	);
	return { occupancy, nominal: readModuleBodies(site, occupancy) };
}

function faceRef(
	bodies: readonly ModuleBody[],
	body: string,
	facing: 'roof' | 'wall'
): BodyFaceRef {
	const patch = bodies
		.find(({ id }) => id === body)
		?.patches.find(({ normal }) => (facing === 'roof' ? normal[2] > 0 : normal[1] < 0));
	if (!patch) throw new RangeError(`Missing ${facing} on ${body}`);
	return { body, face: patch.id };
}

function readInserts(
	bodies: readonly ModuleBody[],
	active: readonly (typeof guests)[number][],
	choices: Choices
) {
	const { depthM, clearanceM, twoHosts } = choices;
	return active.map(({ id, target, face }): BodyInsertParameters => ({
		guest: id,
		depthM,
		clearanceM,
		mode: 'sink',
		hosts: [
			faceRef(bodies, target, face),
			...(twoHosts && id === guests[0].id ? [faceRef(bodies, 'middle', 'roof')] : [])
		]
	}));
}

function readPlacement(body: string, bridge: boolean): BodyPlacementParameters {
	const [x, y, z] = body === 'wall-box' ? defaults.sinkStudyWallFill : defaults.sinkStudyRoofFill;
	const fill: Vec3 = [x, bridge && body === guests[0].id ? defaults.sinkStudyBridgeFillY : y, z];
	return { ...bodyPlacementDefaults, body, fill };
}

export const sinkRecipe = seededStudyOp(
	recipeId,
	version,
	defaults,
	(params: SinkStudyParams, context) => {
		const choices = readChoices(params, context);
		const active = guests.slice(0, choices.count);
		const plan = readPlan(context.runKey.seed);
		const { occupancy, nominal } = readAddresses(plan, active, choices.twoHosts);
		const placements = active.map(({ id }) => readPlacement(id, choices.twoHosts));
		const inserts = readInserts(nominal, active, choices);
		return { plan, occupancy, layout: { placements, inserts }, choices };
	}
);
export { addressSpace as sinkAddress, cellM as sinkCellM };
