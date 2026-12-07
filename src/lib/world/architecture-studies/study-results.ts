import type { GraphDoc, GraphFailure, GraphInputs } from '../../core/dataflow';
import { readModuleBodies, type Occupancy } from '../../domain/module-body';
import type { ConnectionSpec, FittedConnection } from '../../domain/module-connection';
import type { GravityResult } from '../../domain/structure';
import { readFoundations, type BodyModelGeometry, type BearResult } from '../architecture-graph';
import type { ArchitectureSite } from '../architecture-site';
import type { StructureSite } from '../architecture-structure';
import { architectureStudyRegistry } from './registry';
import type { StudyResult } from './study-execution';

type Outcome<T> = Readonly<{ ok: true; value: T }> | GraphFailure<string>;

/** The port kind each study output must carry, so a rewired output cannot reach the projection
 * with a value of another shape. */
const outputKinds = Object.freeze({
	site: 'site',
	bodies: 'module-bodies',
	occupancy: 'occupancy',
	foundations: 'parts',
	placed: 'connection-specs',
	connections: 'connections',
	layout: 'bearing-layout',
	graph: 'member-graph',
	loads: 'loads',
	transfers: 'transfers',
	gravity: 'gravity',
	stair: 'object',
	route: 'polyline',
	loadGraph: 'member-graph',
	docks: 'dock-bearings',
	geometry: 'body-geometry'
});
const studyOutputs = ['connections', 'layout', 'graph', 'loads', 'gravity'] as const;

export function invalidStudy(message: string): GraphFailure<string> {
	return { ok: false, code: 'invalid-document', message };
}

/** Declares the first named output whose port does not carry the kind the study reads. */
export function validateOutputKinds(
	doc: GraphDoc,
	names: readonly (keyof typeof outputKinds)[]
): GraphFailure<string> | undefined {
	for (const outputName of names) {
		const end = doc.outputs[outputName];
		if (!end) return { ...invalidStudy(`Expected the ${outputName} output`), outputName };
		const op = doc.nodes.find(({ id }) => id === end.node)?.op;
		const specs = op === undefined ? undefined : architectureStudyRegistry.get(op)?.portSpecs;
		const kind = specs?.outputs.find(({ name }) => name === end.port)?.kind;
		const expected = outputKinds[outputName];
		if (kind !== expected)
			return {
				ok: false,
				code: 'output-kind-mismatch',
				message: `The ${outputName} output needs ${expected}, but ${end.node}.${end.port} gives ${kind ?? 'an unknown kind'}`,
				nodeId: end.node,
				port: end.port,
				outputName
			};
	}
	return undefined;
}

/** Older graphs may omit the output when the external occupancy directly feeds every adapter. */
export function hasDirectOccupancy(doc: GraphDoc): boolean {
	const adapters = doc.nodes.filter(({ op }) => op === 'occupied-site');
	return (
		adapters.length > 0 &&
		adapters.every(
			({ id: node }) =>
				doc.inputs?.some(
					({ id, to }) => id === 'occupancy' && to.node === node && to.port === 'occupancy'
				) && !doc.edges.some(({ to }) => to.node === node && to.port === 'occupancy')
		)
	);
}

export function checkStudyRunOutputs(doc: GraphDoc): GraphFailure<string> | undefined {
	const required: (keyof typeof outputKinds)[] = ['site', ...studyOutputs];
	if (doc.outputs.occupancy || !hasDirectOccupancy(doc)) required.push('occupancy');
	if (doc.outputs.bodies) required.push('bodies');
	if (doc.outputs.placed) required.push('placed');
	if (doc.outputs.foundations) required.push('foundations');
	for (const name of ['geometry', 'stair', 'route', 'loadGraph', 'transfers'] as const)
		if (doc.outputs[name]) required.push(name);
	return validateOutputKinds(doc, required);
}

function resolveBodies(
	doc: GraphDoc,
	outputs: Readonly<Record<string, unknown>>,
	nodes: Readonly<Record<string, unknown>>,
	site: ArchitectureSite,
	occupancy: Occupancy
): StudyResult['bodies'] {
	const source = doc.edges.find(
		({ to }) => to.node === doc.outputs.layout.node && to.port === 'site'
	)?.from;
	const structure =
		source &&
		(nodes[source.node] as Readonly<Record<string, StructureSite>> | undefined)?.[source.port];
	return (
		(outputs.bodies as StudyResult['bodies'] | undefined) ??
		structure?.bodies ??
		readModuleBodies({ ...site, rights: site.rights ?? [] }, occupancy)
	);
}

function resolveOccupancy(outputs: Readonly<Record<string, unknown>>, bindings: GraphInputs) {
	return {
		occupancy: (outputs.occupancy ?? bindings.occupancy?.value) as Occupancy | undefined,
		placed: (outputs.placed ?? bindings.placed?.value) as readonly ConnectionSpec[] | undefined
	};
}

export function readStudyResult(
	doc: GraphDoc,
	outputs: Readonly<Record<string, unknown>>,
	nodes: Readonly<Record<string, unknown>>,
	bindings: GraphInputs
): Outcome<StudyResult> {
	const missing = ['site', ...studyOutputs].filter((name) => !(name in outputs));
	if (missing.length) return invalidStudy(`Expected the outputs ${missing.join(', ')}`);
	const site = outputs.site as ArchitectureSite;
	const { occupancy, placed } = resolveOccupancy(outputs, bindings);
	if (!occupancy || !placed) return invalidStudy('Expected occupancy and placements');

	return {
		ok: true,
		value: {
			site,
			occupancy,
			placed,
			bodies: resolveBodies(doc, outputs, nodes, site, occupancy),
			foundations:
				(outputs.foundations as StudyResult['foundations'] | undefined) ??
				readFoundations(site, occupancy),
			connections: outputs.connections as readonly FittedConnection[],
			layout: outputs.layout as BearResult['layout'],
			graph: outputs.graph as BearResult['graph'],
			loads: outputs.loads as BearResult['loads'],
			transfers: outputs.transfers as BearResult['transfers'],
			dockContacts: (nodes[doc.outputs.layout.node] as BearResult | undefined)?.dockContacts,
			gravity: outputs.gravity as GravityResult,
			geometry: outputs.geometry as BodyModelGeometry | undefined,
			stair: outputs.stair as StudyResult['stair'],
			route: outputs.route as StudyResult['route'],
			loadGraph: outputs.loadGraph as StudyResult['loadGraph'],
			graphNodes: nodes
		}
	};
}
