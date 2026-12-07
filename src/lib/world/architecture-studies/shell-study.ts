import { shellStudyDefaults as defaults } from '../../../config/module-study';
import type { Vec2, Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import {
	bodyShellRanges,
	bodyShellThicknessM,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters,
	type Occupancy
} from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { addressSpaceOp, type AddressSpaceParameters } from '../architecture-graph';
import { seededStudyOp, studyPlacementDefaults } from './study-recipe';
import type { NodeExecutionContext } from '../../core/dataflow';
import type { PlanInput } from '../architecture-site';
import {
	readShellChoices,
	shellStudyStoreys,
	type ShellChoices,
	type ShellStudyParams
} from './shell-choices';

export { shellCores, type ShellCore, type ShellStudyParams } from './shell-choices';

/** Guests parked in free cells and the insert nodes that pose them after the shell (#232). */
export type ShellStudyExtension = Readonly<{
	guests: readonly Readonly<{
		id: string;
		cells: readonly (readonly [number, number, number])[];
		fill: Vec3;
	}>[];
	inserts: readonly BodyInsertParameters[];
}>;

const cellM = defaults.shellStudyCellM;
const datum = /* Exact arithmetic: origin of the level site. */ 0;
const siteId = 'shell-site';
/** Body ID of the study shell. */
export const shellStudyBody = 'shell';
const shellId = shellStudyBody;
const shellFrame = 'shell-frame';
const degree = /* Exact arithmetic: radians per degree. */ Math.PI / 180;
const width = defaults.shellStudySiteCells * cellM;
const outline: readonly Vec2[] = [
	[datum, datum],
	[width, datum],
	[width, width],
	[datum, width]
];
const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: datum, levelHeightM: defaults.shellStudyLevelM }
};
// One reserved level above the tallest core holds the optional guest.
const levels = shellStudyStoreys + 1;

function planAt(seed: number): { plan: PlanInput; pitch: number } {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: cellM },
		site: { origin: [datum, datum], bearing: datum, outline },
		heightAt: () => datum
	});
	return {
		plan: {
			kind: 'carrier',
			grid,
			levels,
			parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
		},
		// The square grid splits the site into equal bays close to the target bay size.
		pitch: width / Math.round(Math.sqrt(grid.cells.length))
	};
}

function readOccupancy(
	plan: PlanInput,
	pitch: number,
	choices: ShellChoices,
	guest: boolean,
	extension?: ShellStudyExtension
) {
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = { ...addressed.value, rights: [[siteId]] };
	const [x0, y0] = defaults.shellStudyOriginCell;
	const [w, d, storeys] = choices.footprint;
	const owners = new Map<string, string>();
	for (let x = x0; x < x0 + w; x++)
		for (let y = y0; y < y0 + d; y++)
			for (let z = 0; z < storeys; z++) owners.set([x, y, z].join(), 'main');
	for (const { id, cell, storeys: wingStoreys } of choices.wings)
		for (let z = 0; z < wingStoreys; z++) owners.set([...cell, z].join(), id);
	if (guest) owners.set([x0, y0, storeys].join(), 'guest');
	for (const { id, cells } of extension?.guests ?? [])
		for (const cell of cells) owners.set(cell.join(), id);
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
			const [x, y] = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
			const id = owners.get([Math.floor(x / pitch), Math.floor(y / pitch), cell.level].join());
			return id ? [[cell.id, id]] : [];
		})
	);
	return occupancy;
}

function readPlacements(choices: ShellChoices): BodyPlacementParameters[] {
	return [
		{ ...studyPlacementDefaults, body: 'main' },
		...choices.wings.map(({ id, side, fill }): BodyPlacementParameters => {
			const across = side === 'east' || side === 'west';
			const unit = studyPlacementDefaults.fill[0];
			return {
				...studyPlacementDefaults,
				body: id,
				fill: across ? [unit, fill, unit] : [fill, unit, unit]
			};
		})
	];
}

function readFrame(choices: ShellChoices, pitch: number): BodyFrameParameters {
	const [x0, y0] = defaults.shellStudyOriginCell;
	const [w, d] = choices.footprint;
	const half = /* Exact arithmetic: midpoint weight. */ 0.5;
	return {
		frame: shellFrame,
		parent: 'world',
		pivotM: [(x0 + w * half) * pitch, (y0 + d * half) * pitch, datum],
		offsetM: [datum, datum, datum],
		yawRad: choices.yawDeg * degree
	};
}

/** Resolves a seeded core, its shell and the real downstream load case. An extension adds
 * parked guests and the insert nodes that pose them after the shell. */
export function readShellLayout(
	seed: number,
	choices: ShellChoices,
	params: ShellStudyParams = {},
	extension?: ShellStudyExtension
) {
	const { plan, pitch } = planAt(seed);
	const occupancy = readOccupancy(plan, pitch, choices, params.guest ?? false, extension);
	const core = ['main', ...choices.wings.map(({ id }) => id)] as const;
	const shell: BodyShellParameters = {
		body: shellId,
		core,
		frame: shellFrame,
		offsetM: choices.offsetM,
		thicknessM: bodyShellThicknessM,
		facets: choices.facets,
		rimM: choices.rimM
	};
	const frame = readFrame(choices, pitch);
	return {
		plan,
		occupancy,
		choices,
		shell,
		frame,
		layout: {
			frames: [frame],
			placements: [
				...readPlacements(choices),
				...(extension?.guests ?? []).map(({ id, fill }): BodyPlacementParameters => ({
					...studyPlacementDefaults,
					body: id,
					fill
				}))
			],
			inserts: extension?.inserts
		}
	};
}
const shellConfig = [defaults, bodyShellRanges];
export const shellRecipe = seededStudyOp(
	'shell-ensemble',
	'2',
	shellConfig,
	(params: ShellStudyParams, context: NodeExecutionContext) =>
		readShellLayout(context.runKey.seed, readShellChoices(context, params), params)
);
export { shellConfig };
export { addressSpace as shellAddress };
