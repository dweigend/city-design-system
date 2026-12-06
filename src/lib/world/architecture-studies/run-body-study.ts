import type { GraphDoc, GraphEdge, GraphInputs, GraphNode } from '../../core/dataflow';
import type { ModuleBody } from '../../domain/module-body';
import type { GravityResult } from '../../domain/structure';
import type { ConnectionLayout } from '../architecture-connections';
import type { ArchitectureSite } from '../architecture-site';
import type { AddressSpaceParameters } from '../architecture-graph';
import type { FrameStudyGeometry } from './gangway-bearings';
import type { BodyModelGeometry } from '../architecture-graph';
import { frameAddress, frameRecipe, type FrameStudyParams } from './frame-study';
import type { BearResult } from '../architecture-graph';
import { createArchitecturePipelineDoc } from '../architecture-graph';
import { readArchitectureStudyGraph } from './registry';
import { pierceRecipe, type PierceStudyParams } from './pierce-study';
import { shellAddress, shellRecipe, type ShellStudyParams } from './shell-study';
import { sinkAddress, sinkRecipe, type SinkStudyParams } from './sink-study';
import {
	defaultSpanMode,
	readDefaultReach,
	spanAddress,
	spanRecipe,
	type SpanStudyParams
} from './span-study';
import { studyVersion, type SelectedStudySpan } from './study-recipe';
import { readStudySite } from './study-site';
import { randomHouseConfigRevision, readHouseSeed, type RandomHouse } from './random-house';

type Recipe =
	| typeof frameRecipe
	| typeof sinkRecipe
	| typeof spanRecipe
	| typeof shellRecipe
	| typeof pierceRecipe;
type RecipeParams<R extends Recipe> = Parameters<R['runWithContext']>[1]['choices'];
type RecipeOutput<R extends Recipe> = Extract<
	ReturnType<R['runWithContext']>,
	{ ok: true }
>['value'];

function wire(from: string, port: string, node: string, input = port): GraphEdge {
	return {
		id: `${from}/${port}/${node}/${input}`,
		from: { node: from, port },
		to: { node, port: input }
	};
}

function createBodyStudyDoc<R extends Recipe>(
	recipe: R,
	choices: RecipeParams<R>,
	addressSpace: AddressSpaceParameters,
	selectSpan = false
): GraphDoc {
	const id = recipe.id;
	const frame = id === frameRecipe.id;
	const shell = id === shellRecipe.id || id === pierceRecipe.id;
	const inserts = id === sinkRecipe.id || id === pierceRecipe.id;
	const base = createArchitecturePipelineDoc({ addressSpace, suggestions: frame, system: 'stack' });
	const nodes: GraphNode[] = [
		{
			id,
			op: id,
			params: { version: studyVersion, configRevision: recipe.configRevision, choices }
		},
		{ id: 'body-state', op: 'body-state' },
		{ id: 'place-study-bodies', op: 'place-study-bodies' },
		{ id: 'placed-site', op: 'placed-site' }
	];
	const edges: GraphEdge[] = [
		wire(id, 'plan', 'address-space'),
		wire(id, 'occupancy', 'occupied-site'),
		wire(id, 'layout', 'place-study-bodies'),
		wire('occupied-site', 'structureSite', 'body-state', 'site'),
		wire('occupied-site', 'structureSite', 'placed-site', 'site'),
		wire('body-state', 'state', 'place-study-bodies')
	];
	let last = 'place-study-bodies';
	if (shell) {
		nodes.push({ id: 'body-shell', op: 'body-shell', params: { version: studyVersion } });
		edges.push(
			wire(last, 'state', 'body-shell'),
			wire(id, 'shell', 'body-shell'),
			wire('occupied-site', 'structureSite', 'body-shell', 'site')
		);
		last = 'body-shell';
	}
	if (inserts) {
		nodes.push({ id: 'insert-study-guests', op: 'insert-study-guests' });
		edges.push(
			wire(last, 'state', 'insert-study-guests'),
			wire(id, 'layout', 'insert-study-guests')
		);
		last = 'insert-study-guests';
	}
	if (selectSpan) {
		nodes.push(
			{ id: 'select-span-ports', op: 'select-span-ports', params: { version: studyVersion } },
			{ id: 'body-span', op: 'body-span', params: { version: studyVersion } }
		);
		edges.push(
			wire(last, 'state', 'select-span-ports'),
			wire(id, 'spanSettings', 'select-span-ports'),
			wire(last, 'state', 'body-span'),
			wire('select-span-ports', 'span', 'body-span'),
			wire('occupied-site', 'structureSite', 'body-span', 'site')
		);
		last = 'body-span';
	}
	edges.push(wire(last, 'state', 'placed-site'));
	if (frame) {
		nodes.push({ id: 'gangway-end-bearings', op: 'gangway-end-bearings' });
		edges.push(
			wire('placed-site', 'geometry', 'gangway-end-bearings'),
			wire('connect', 'connections', 'gangway-end-bearings'),
			wire('placed-site', 'structureSite', 'gangway-end-bearings', 'site')
		);
	}
	return {
		...base,
		nodes: [...nodes, ...base.nodes],
		inputs: base.inputs?.filter(({ id }) => id === 'placed'),
		edges: [
			...base.edges.map((edge) =>
				edge.id === 'structure-site' && frame
					? { ...edge, from: { node: 'gangway-end-bearings', port: 'site' } }
					: edge.id === 'connection-site' || edge.id === 'structure-site'
						? { ...edge, from: { ...edge.from, node: 'placed-site' } }
						: edge
			),
			...edges
		],
		outputs: {
			...base.outputs,
			choices: { node: id, port: 'choices' },
			bodies: { node: 'placed-site', port: 'bodies' },
			geometry: { node: frame ? 'gangway-end-bearings' : 'placed-site', port: 'geometry' }
		}
	};
}

const inputs = { placed: { value: [], revision: 'empty' } } satisfies GraphInputs;

function run<R extends Recipe>(
	seed: number,
	recipe: R,
	params: RecipeParams<R>,
	addressSpace: AddressSpaceParameters,
	selectSpan = false
) {
	const choices = Object.fromEntries(
		Object.entries(params).filter(([, value]) => value !== undefined)
	) as RecipeParams<R>;
	const doc = createBodyStudyDoc(recipe, choices, addressSpace, selectSpan);
	const result = readArchitectureStudyGraph(doc, { seed, inputs });
	if (!result.ok) throw new RangeError(result.message);
	const { nodes, outputs } = result.value;
	const resolved = nodes[recipe.id] as RecipeOutput<R>;
	return {
		...resolved,
		doc,
		inputs,
		selectedSpan: nodes['select-span-ports'] as SelectedStudySpan | undefined,
		addressed: outputs.site as ArchitectureSite,
		bodies: outputs.bodies as readonly ModuleBody[],
		geometry: outputs.geometry as BodyModelGeometry,
		bearing: nodes.bear as BearResult,
		gravity: outputs.gravity as GravityResult,
		connections: (nodes.connect as ConnectionLayout).connections,
		revision: {
			recipe: JSON.stringify([recipe.id, recipe.version, seed, resolved.choices]),
			config: recipe.configRevision
		}
	};
}

/** Resolves the local frame ensemble through the shared architecture graph. */
export function readFrameStudy(seed: number, params: FrameStudyParams) {
	const result = run(seed, frameRecipe, params, frameAddress);
	const site = readStudySite(
		{ ...result.addressed, parcels: result.displayParcels },
		result.plan,
		frameAddress.lattice
	);
	return {
		...result,
		geometry: result.geometry as FrameStudyGeometry,
		site,
		frames: result.layout.frames
	};
}

/** Resolves the insertion ensemble through the shared architecture graph. */
export function readSinkStudy(seed: number, params: SinkStudyParams) {
	return run(seed, sinkRecipe, params, sinkAddress);
}

/** Resolves the span ensemble and selects ports on the placed bodies. */
export function readSpanStudy(seed: number, params: SpanStudyParams = {}) {
	const { mode = defaultSpanMode, blocked = false } = params;
	const maxSpanM = params.maxSpanM ?? readDefaultReach(blocked);
	const result = run(seed, spanRecipe, { mode, maxSpanM, blocked }, spanAddress, mode !== 'off');
	return { ...result, mode, maxSpanM, frames: result.layout.frames };
}

/** Resolves the shell ensemble through the shared architecture graph. */
export function readShellStudy(seed: number, params: ShellStudyParams = {}) {
	return run(seed, shellRecipe, params, shellAddress);
}

/** Resolves the shell and seeded pierces through the shared architecture graph. */
export function readPierceStudy(seed: number, params: PierceStudyParams = {}) {
	return run(seed, pierceRecipe, params, shellAddress);
}

export type {
	FrameStudyParams,
	SinkStudyParams,
	SpanStudyParams,
	ShellStudyParams,
	PierceStudyParams
};
export { shellStudyBody } from './shell-study';

/** Generates the original sandbox house from the registered, replayable seed node. */
export function buildStudyHouse(seed: string): RandomHouse {
	const op = 'random-house';
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: op, op, params: { version: studyVersion, configRevision: randomHouseConfigRevision } }
		],
		edges: [],
		outputs: { house: { node: op, port: 'house' } }
	};
	const result = readArchitectureStudyGraph(doc, { seed: readHouseSeed(seed) });
	if (!result.ok) throw new RangeError(result.message);
	return result.value.outputs.house as RandomHouse;
}
