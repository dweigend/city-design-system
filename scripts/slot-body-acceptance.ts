import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defaults } from '../src/config/module-body';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphDoc,
	type Op
} from '../src/lib/core/dataflow';
import { bounds, type Vec3 } from '../src/lib/core/geometry';
import { required } from '../src/lib/core/invariant';
import { encodeKey } from '../src/lib/core/ref';
import {
	bodyPlacementDefaults,
	type ModuleBody,
	type Occupancy
} from '../src/lib/domain/module-body';
import type { GravityResult } from '../src/lib/domain/structure';
import { TerrainGrid } from '../src/lib/domain/terrain-grid';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type AddressSpaceParameters,
	type BearResult,
	type BodyModelGeometry
} from '../src/lib/world/architecture-graph';
import type { PlanInput } from '../src/lib/world/architecture-site';
import { readVariantAcceptance, type AcceptanceInput } from '../src/lib/world/variant-acceptance';
import { house } from './config/slot-body-acceptance';
import { renderVariantContactSheet } from './variant-acceptance';

type Params = Readonly<{ fill?: Vec3; setbackM?: number; rectangular?: boolean }>;
const body = 'house';
const version = '1';
const recipeId = 'slot-house';
const single = /* Exact arithmetic: one storey and at least one bay. */ 1;
const origin = /* Exact arithmetic: fixture site datum. */ 0;
const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: origin, levelHeightM: house.slotHouseStoreyM }
};

type Footprint = { length: number; width: number };
const houseRecipeOp = {
	id: recipeId,
	version,
	ports: { inputs: [], outputs: ['footprint'] },
	run: () => ({ ok: false, code: 'missing-seed', message: 'Slot house requires its graph seed' }),
	runWithContext(_, __, { deriveRandom }) {
		const draw = (field: string) =>
			deriveRandom(encodeKey([version, field, body])).number({
				min: house.slotHouseMinBays,
				max: house.slotHouseMaxBays + single,
				integer: true
			}) * house.slotHouseCellM;
		return { ok: true, value: { length: draw('length'), width: draw('width') } };
	}
} satisfies Op<undefined, Footprint, undefined>;
const recipe = createGraphEvaluator(createOpRegistry([houseRecipeOp]));
const recipeDoc = {
	format: 'dataflow/1',
	nodes: [{ id: recipeId, op: recipeId }],
	edges: [],
	outputs: { footprint: { node: recipeId, port: 'footprint' } }
} satisfies GraphDoc;

/** Runs one fixed, reproducible small-house recipe through placement, bearing and gravity. */
export function generate(seed: number, params: Params): AcceptanceInput {
	const drawn = recipe.evaluateGraph(recipeDoc, { seed });
	if (!drawn.ok) throw new RangeError(drawn.message);
	const footprint = params.rectangular
		? {
				length: house.slotHouseMaxBays * house.slotHouseCellM,
				width: house.slotHouseMinBays * house.slotHouseCellM
			}
		: (drawn.value.outputs.footprint as Footprint);
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: house.slotHouseCellM },
		site: { origin: [origin, origin], bearing: origin, ...footprint },
		heightAt: () => origin
	});
	const plan: PlanInput = {
		kind: 'carrier',
		grid,
		levels: single,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [body]]))
	};
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const occupancy: Occupancy = new Map(addressed.value.space.cells.map(({ id }) => [id, body]));
	const placement = {
		...bodyPlacementDefaults,
		body,
		fill: params.fill ?? bodyPlacementDefaults.fill,
		setbackM: params.setbackM ?? bodyPlacementDefaults.setbackM
	};
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyPlacements: [placement],
		suggestions: false,
		system: 'stack'
	});
	const revision = {
		recipe: JSON.stringify([recipeId, version, seed, footprint, placement]),
		config: JSON.stringify([house, defaults])
	};
	const result = readArchitectureGraph(doc, {
		seed,
		inputs: {
			plan: { value: plan, revision: revision.recipe },
			occupancy: { value: occupancy, revision: revision.recipe },
			placed: { value: [], revision: 'empty' }
		}
	});
	if (!result.ok) throw new RangeError(result.message);
	const geometry = result.value.outputs.geometry as BodyModelGeometry;
	const bearing = result.value.nodes.bear as BearResult;
	const legacy = result.value.nodes['occupied-site'] as {
		structureSite: { bodies: readonly ModuleBody[] };
	};
	const patches = legacy.structureSite.bodies.flatMap((entry) => entry.patches);
	const bodyJoints = [...new Set([...bearing.layout.cellJoints.values()].flat())];
	return {
		geometry,
		revision,
		storeysM: { [origin]: origin, [single]: house.slotHouseStoreyM },
		solids: [{ body, facesM: geometry.faces.map(({ outerM }) => outerM) }],
		operations: [
			{
				kind: 'placement',
				id: 'house-placement',
				body,
				fill: placement.fill,
				setbackM: placement.setbackM,
				slotBoundsM: required(bounds(patches.flatMap(({ loop }) => loop)), 'slot bounds'),
				fullBodyBoundsM: required(bounds(patches.flatMap(({ inset }) => inset)), 'full body bounds')
			}
		],
		bear: {
			graph: bearing.graph,
			bodyJoints: { [body]: bodyJoints },
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		},
		gravity: result.value.outputs.gravity as GravityResult
	};
}

/** Eight seed runs and four controlled changes on a fixed square-plot seed. */
export function runSlotBodyAcceptance() {
	const half = defaults.bodyFillMin;
	const full = defaults.bodyFillDefault;
	const baseline = readVariantAcceptance({
		generate,
		seeds: house.slotHouseSeeds,
		paramChanges: [{ label: 'Seeded fill', params: { fill: [half, full, full] } }]
	});
	const changes = readVariantAcceptance({
		generate,
		seeds: [house.slotHouseChangeSeed],
		paramChanges: [
			{ label: 'Half fill', params: { fill: [half, half, half] } },
			{ label: 'Full fill', params: { fill: [full, full, full] } },
			{ label: 'Maximum setback', params: { setbackM: defaults.bodySetbackMaxM } },
			{ label: 'Non-square grid', params: { rectangular: true, fill: [half, full, half] } }
		]
	});
	return {
		report: {
			coherent: baseline.report.coherent + changes.report.coherent,
			total: baseline.report.total + changes.report.total,
			variants: [...baseline.report.variants, ...changes.report.variants],
			diversity: [...baseline.report.diversity, ...changes.report.diversity]
		},
		contactSheet: [...baseline.contactSheet, ...changes.contactSheet]
	};
}

if (import.meta.main) {
	const out = process.argv[2];
	if (!out) throw new RangeError('Usage: bun scripts/slot-body-acceptance.ts <output-dir>');
	const { report, contactSheet } = runSlotBodyAcceptance();
	await mkdir(out, { recursive: true });
	await Promise.all([
		writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n'),
		writeFile(join(out, 'contact-sheet.svg'), renderVariantContactSheet(contactSheet))
	]);
	console.log(`${report.coherent}/${report.total} coherent`);
	for (const { label, seed, failures } of report.variants)
		for (const failure of failures) console.error(label, seed, failure.message);
	if (report.total !== report.coherent) process.exitCode = 1;
}
