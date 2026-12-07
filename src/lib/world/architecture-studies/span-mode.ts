import type { Endpoint, GraphDoc, GraphEdge, GraphNode } from '../../core/dataflow';
import { defaultSpanMode, spanRecipe, type SpanStudyParams } from './span-study';
import { readUpstreamDoc } from './study-document';
import { studyVersion } from './study-recipe';

export function wire(from: string, port: string, node: string, input = port): GraphEdge {
	return {
		id: `${from}/${port}/${node}/${input}`,
		from: { node: from, port },
		to: { node, port: input }
	};
}

const selectorOp = 'select-span-ports';
const spanOp = 'body-span';

function readSpanRecipe(doc: GraphDoc): GraphNode | undefined {
	const recipes = doc.nodes.filter(({ op }) => op === spanRecipe.id);
	const output = doc.outputs.choices?.node;
	return recipes.find(({ id }) => id === output) ?? (recipes.length === 1 ? recipes[0] : undefined);
}

function readSpanStudyMode(recipe: GraphNode | undefined): SpanStudyParams['mode'] {
	if (!recipe) return undefined;
	const params = recipe.params as { choices?: SpanStudyParams } | undefined;
	return params?.choices?.mode ?? defaultSpanMode;
}

export function createSpanStages(
	state: Endpoint,
	{
		recipe,
		site,
		selector = selectorOp,
		span = spanOp
	}: { recipe: string; site: Endpoint; selector?: string; span?: string }
) {
	const nodes: GraphNode[] = [
		{ id: selector, op: selectorOp, params: { version: studyVersion } },
		{ id: span, op: spanOp, params: { version: studyVersion } }
	];
	return {
		nodes,
		edges: [
			wire(state.node, state.port, selector, 'state'),
			wire(recipe, 'spanSettings', selector),
			wire(state.node, state.port, span, 'state'),
			wire(selector, 'span', span),
			wire(site.node, site.port, span, 'site')
		],
		last: span
	};
}

function readStage(doc: GraphDoc, from: Endpoint, input: string, op: string): string | undefined {
	return doc.edges.find(
		(edge) =>
			edge.from.node === from.node &&
			edge.from.port === from.port &&
			edge.to.port === input &&
			doc.nodes.some(({ id, op: kind }) => id === edge.to.node && kind === op)
	)?.to.node;
}

function readSpanStages(doc: GraphDoc, recipe: string) {
	const pipeline = readUpstreamDoc(doc, 'geometry');
	if (!pipeline) return;
	const selector = readStage(
		pipeline,
		{ node: recipe, port: 'spanSettings' },
		'spanSettings',
		selectorOp
	);
	if (!selector) return;
	const span = readStage(pipeline, { node: selector, port: 'span' }, 'span', spanOp);
	if (span) return { selector, span };
}

function unusedId(doc: GraphDoc, op: string): string {
	let id = op;
	for (let suffix = 1; doc.nodes.some((node) => node.id === id); suffix++) id = `${op}-${suffix}`;
	return id;
}

function addSpanStages(doc: GraphDoc, recipe: string): GraphDoc {
	if (readSpanStages(doc, recipe)) return doc;
	const published = doc.outputs.geometry?.node;
	const incoming = doc.edges.find(({ to }) => to.node === published && to.port === 'state');
	const site = doc.edges.find(({ to }) => to.node === published && to.port === 'site');
	if (!incoming || !site) return doc;
	const stages = createSpanStages(incoming.from, {
		recipe,
		site: site.from,
		selector: unusedId(doc, selectorOp),
		span: unusedId(doc, spanOp)
	});
	return {
		...doc,
		nodes: [...doc.nodes, ...stages.nodes],
		edges: [
			...doc.edges.map((edge) =>
				edge === incoming ? { ...edge, from: { node: stages.last, port: 'state' } } : edge
			),
			...stages.edges
		]
	};
}

function removeSpanStages(doc: GraphDoc, recipe: string): GraphDoc {
	const stages = readSpanStages(doc, recipe);
	if (!stages) return doc;
	const { selector, span } = stages;
	const before = doc.edges.find(({ to }) => to.node === span && to.port === 'state');
	if (!before) return doc;
	const ownsSpanStage = (node: string) => node === span || node === selector;
	return {
		...doc,
		nodes: doc.nodes.filter(({ id }) => !ownsSpanStage(id)),
		inputs: doc.inputs?.filter(({ to }) => !ownsSpanStage(to.node)),
		edges: doc.edges.flatMap((edge) =>
			ownsSpanStage(edge.to.node) || edge.from.node === selector
				? []
				: [edge.from.node === span ? { ...edge, from: before.from } : edge]
		),
		outputs: Object.fromEntries(
			Object.entries(doc.outputs).filter(([, output]) => !ownsSpanStage(output.node))
		)
	};
}

/** Adds or bypasses the fixture's span stages when its recipe switches into or out of Off. */
export function createSpanModeDoc(doc: GraphDoc, previous: GraphDoc): GraphDoc {
	const recipe = readSpanRecipe(doc);
	const mode = readSpanStudyMode(recipe);
	const old = readSpanStudyMode(readSpanRecipe(previous));
	if (!recipe || !mode || !old || (mode === 'off') === (old === 'off')) return doc;
	return mode === 'off' ? removeSpanStages(doc, recipe.id) : addSpanStages(doc, recipe.id);
}
