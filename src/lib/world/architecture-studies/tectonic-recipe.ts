import type { GraphDoc, Op } from '../../core/dataflow';
import { defaults } from '../../../config/tectonic-studies';
import { addressSpaceOp, bearOp } from '../architecture-graph';
import { resolveTestHouse, type HouseChoices } from './tectonic-houses';
import type { TectonicBindings } from './tectonic-bindings';

const version = '1';
const configRevision = JSON.stringify(defaults);
type Parameters = Readonly<{
	version: typeof version;
	configRevision: string;
	choices: HouseChoices;
}>;
type Output = Omit<ReturnType<typeof resolveTestHouse>, 'doc'> &
	Readonly<{ pipelineDoc: GraphDoc }>;

const portSpecs: NonNullable<Op<unknown, unknown, unknown>['portSpecs']> = {
	inputs: [
		{ name: 'plan', kind: 'plan', optional: true },
		{ name: 'occupancy', kind: 'occupancy', optional: true }
	],
	outputs: [
		{ name: 'geometry', kind: 'body-geometry' },
		{ name: 'bodies', kind: 'module-bodies' },
		{ name: 'site', kind: 'site' },
		{ name: 'occupancy', kind: 'occupancy' },
		{ name: 'gravity', kind: 'gravity' },
		{ name: 'bearing', kind: 'bearing' },
		{ name: 'addressSpace', kind: 'address-space-parameters' },
		{ name: 'storeyM', kind: 'number' },
		{ name: 'route', kind: 'polyline', optional: true },
		{ name: 'stair', kind: 'external-stair-parameters', optional: true },
		{ name: 'constraintDelta', kind: 'occupancy-delta', optional: true },
		{ name: 'constraintResolution', kind: 'constraint-resolution', optional: true },
		{ name: 'pipelineDoc', kind: 'graph-document' }
	]
};

type RawOutput = Output &
	Partial<Readonly<{ graph: Output['bearing']['graph']; loadGraph: Output['bearing']['graph'] }>>;
type SavedGraph = ReturnType<typeof bearOp.checkpoint.save>['graph'];
type SavedOutput = Omit<RawOutput, 'site' | 'bearing' | 'occupancy' | 'graph' | 'loadGraph'> &
	Readonly<{
		site: ReturnType<typeof addressSpaceOp.checkpoint.save>;
		bearing: ReturnType<typeof bearOp.checkpoint.save>;
		occupancy: readonly (readonly [string, string])[];
		graph?: SavedGraph;
		loadGraph?: SavedGraph;
	}>;

const saveGraph = (graph: Output['bearing']['graph']): SavedGraph =>
	bearOp.checkpoint.save({ graph } as Output['bearing']).graph;
const restoreGraph = (graph: SavedGraph) => bearOp.checkpoint.restore({ graph }).graph;

function saveTectonic(output: Output): SavedOutput {
	const { site, bearing, occupancy, graph, loadGraph, ...rest } = output as RawOutput;
	return {
		...rest,
		site: addressSpaceOp.checkpoint.save(site),
		bearing: bearOp.checkpoint.save(bearing),
		occupancy: [...occupancy.entries()],
		...(graph && { graph: saveGraph(graph) }),
		...(loadGraph && { loadGraph: saveGraph(loadGraph) })
	};
}

function restoreTectonic(snapshot: unknown): Output {
	const { site, bearing, occupancy, graph, loadGraph, ...rest } = snapshot as SavedOutput;
	return {
		...rest,
		site: addressSpaceOp.checkpoint.restore(site),
		bearing: bearOp.checkpoint.restore(bearing),
		occupancy: new Map(occupancy),
		...(graph && { graph: restoreGraph(graph) }),
		...(loadGraph && { loadGraph: restoreGraph(loadGraph) })
	};
}

export const tectonicHouseOp = {
	id: 'tectonic-house' as const,
	version,
	portSpecs,
	ports: {
		inputs: portSpecs.inputs.map(({ name }) => name),
		outputs: portSpecs.outputs.map(({ name }) => name)
	},
	run: () => ({
		ok: false,
		code: 'missing-seed',
		message: 'A tectonic recipe needs its graph seed'
	}),
	runWithContext(input, params, context) {
		if (params?.version !== version || params.configRevision !== configRevision || !params.choices)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned tectonic choices'
			};
		const { doc: pipelineDoc, ...resolved } = resolveTestHouse(params.choices, context, input);
		return { ok: true, value: { ...resolved, pipelineDoc } };
	},
	checkpoint: { save: saveTectonic, restore: restoreTectonic }
} satisfies Op<TectonicBindings, Output, Parameters>;

export function createTectonicHouseParameters(choices: HouseChoices): Parameters {
	return { version, configRevision, choices };
}

export function createTectonicHouseDoc(choices: HouseChoices): GraphDoc {
	const op = tectonicHouseOp.id;
	return {
		format: 'dataflow/1',
		nodes: [{ id: op, op, params: createTectonicHouseParameters(choices) }],
		edges: [],
		inputs: portSpecs.inputs.map(({ name, kind }) => ({
			id: name,
			kind,
			to: { node: op, port: name }
		})),
		outputs: Object.fromEntries(
			portSpecs.outputs.map(({ name }) => [name, { node: op, port: name }])
		)
	};
}

export type TectonicHouseOutput = Output;
