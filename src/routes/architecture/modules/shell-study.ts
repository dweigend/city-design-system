import { shellStudyDefaults as defaults } from '../../../config/module-study';
import type { Vec2, Vec3 } from '../../../lib/core/geometry';
import { readLoopCenter } from '../../../lib/domain/address-space';
import {
	bodyPlacementDefaults,
	bodyShellRanges,
	bodyShellThicknessM,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters,
	type ModuleBody,
	type Occupancy
} from '../../../lib/domain/module-body';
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
import type { PlanInput } from '../../../lib/world/architecture-site';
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
		{ ...bodyPlacementDefaults, body: 'main' },
		...choices.wings.map(({ id, side, fill }): BodyPlacementParameters => {
			const across = side === 'east' || side === 'west';
			const unit = bodyPlacementDefaults.fill[0];
			return {
				...bodyPlacementDefaults,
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
export function readShellStudy(
	seed: number,
	params: ShellStudyParams = {},
	extension?: ShellStudyExtension
) {
	const choices = readShellChoices(seed, params);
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
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyFrames: [frame],
		bodyPlacements: [
			...readPlacements(choices),
			...(extension?.guests ?? []).map(({ id, fill }): BodyPlacementParameters => ({
				...bodyPlacementDefaults,
				body: id,
				fill
			}))
		],
		bodyShells: [shell],
		...(extension && { bodyInserts: extension.inserts }),
		suggestions: false,
		system: 'stack'
	});
	const revision = {
		recipe: JSON.stringify([
			'shell-study/1',
			seed,
			choices,
			params.guest ?? false,
			...(extension ? [extension] : [])
		]),
		config: JSON.stringify([defaults, bodyShellRanges])
	};
	const inputs = {
		plan: { value: plan, revision: String(seed) },
		occupancy: { value: occupancy, revision: revision.recipe },
		placed: { value: [], revision: 'empty' }
	};
	const result = readArchitectureGraph(doc, { seed, inputs });
	if (!result.ok) throw new RangeError(result.message);
	const { outputs, nodes } = result.value;
	return {
		doc,
		choices,
		shell,
		frame,
		occupancy,
		revision,
		inputs,
		bodies: outputs.bodies as readonly ModuleBody[],
		geometry: outputs.geometry as BodyModelGeometry,
		bearing: nodes.bear as BearResult,
		gravity: outputs.gravity as GravityResult
	};
}
