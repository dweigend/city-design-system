import { defaults } from '../../../config/graph-editor';
import type {
	GraphEditorDiagnostic,
	GraphEditorEdge,
	GraphEditorEndpoint,
	GraphEditorNode,
	GraphEditorPosition,
	GraphEditorView
} from './types';

function readLongestPaths(nodes: readonly GraphEditorNode[], edges: readonly GraphEditorEdge[]) {
	const rank = new Map(
		nodes.map(({ id }) => [id, /* Exact arithmetic: every node starts in the first rank. */ 0])
	);
	const wires = edges.filter(({ from, to }) => rank.has(from.node) && rank.has(to.node));
	// A cycle cannot rank past the node count, so the loop ends on any wiring.
	for (let pass = 0; pass < nodes.length; pass++)
		for (const { from, to } of wires) {
			const reach = Math.min((rank.get(from.node) ?? 0) + 1, nodes.length);
			if (reach > (rank.get(to.node) ?? 0)) rank.set(to.node, reach);
		}
	return { rank, wires };
}

/** Longest-path ranks with each source pulled up to just before its nearest consumer. */
function readRanks(nodes: readonly GraphEditorNode[], edges: readonly GraphEditorEdge[]) {
	const { rank, wires } = readLongestPaths(nodes, edges);
	const targets = new Set(wires.map(({ to }) => to.node));
	for (const { id } of nodes) {
		if (targets.has(id)) continue;
		const consumers = wires.filter(({ from }) => from.node === id).map(({ to }) => to.node);
		if (consumers.length)
			rank.set(id, Math.max(0, Math.min(...consumers.map((node) => rank.get(node) ?? 0)) - 1));
	}
	return rank;
}

/** Estimated drawn height: one line each for the header, every port and every parameter,
 * plus one line of padding. */
function readNodeHeight({ inputs, outputs, parameters = [] }: GraphEditorNode) {
	return (
		(inputs.length +
			outputs.length +
			parameters.length +
			/* Exact arithmetic: the header line and one line of padding. */ 2) *
		defaults.lineHeightPx
	);
}

/** Places ranks left to right and wraps them into bands, stacking nodes that share a rank. */
function readAutoPositions(nodes: readonly GraphEditorNode[], edges: readonly GraphEditorEdge[]) {
	const rank = readRanks(nodes, edges);
	const { columnGapPx, slotGapPx, bandGapPx, wrapColumns } = defaults;
	const columns = new Map<number, { node: GraphEditorNode; offset: number }[]>();
	const depths = new Map<number, number>();
	for (const node of nodes) {
		const ranked = rank.get(node.id) ?? 0;
		const offset = depths.get(ranked) ?? 0;
		columns.set(ranked, [...(columns.get(ranked) ?? []), { node, offset }]);
		depths.set(ranked, offset + readNodeHeight(node) + slotGapPx);
	}
	const band = (ranked: number) => Math.floor(ranked / wrapColumns);
	const bandCount = band(Math.max(0, ...columns.keys())) + 1;
	const bandTops = [/* Exact arithmetic: the first band starts at the origin. */ 0];
	for (let index = 1; index < bandCount; index++) {
		const above = [...depths].filter(([ranked]) => band(ranked) === index - 1);
		bandTops.push(
			bandTops[index - 1] + Math.max(0, ...above.map(([, depth]) => depth)) + bandGapPx
		);
	}
	const positions = new Map<string, GraphEditorPosition>();
	for (const [ranked, column] of columns)
		for (const { node, offset } of column)
			positions.set(node.id, {
				x: (ranked % wrapColumns) * columnGapPx,
				y: bandTops[band(ranked)] + offset
			});
	return positions;
}

/** Places unpositioned nodes, attaches each diagnostic to its node, port or edge, and keeps
 * the rest as general messages. Explicit positions win, and moving one node never moves another. */
export function readGraphEditorView(
	nodes: readonly GraphEditorNode[],
	edges: readonly GraphEditorEdge[],
	diagnostics: readonly GraphEditorDiagnostic[] = []
): GraphEditorView {
	const auto = readAutoPositions(nodes, edges);
	const nodeIds = new Set(nodes.map(({ id }) => id));
	const edgeIds = new Set(edges.map(({ id }) => id));
	const onNode = (id: string) => diagnostics.filter(({ nodeId }) => nodeId === id);
	const onEdge = (id: string) => diagnostics.filter(({ edgeId }) => edgeId === id);
	return {
		nodes: nodes.map((node) => {
			const found = onNode(node.id);
			return {
				...node,
				position: node.position ?? (auto.get(node.id) as GraphEditorPosition),
				status: found.length ? 'error' : 'ok',
				messages: found.map(({ message }) => message),
				portIssues: [...new Set(found.flatMap(({ port }) => (port ? [port] : [])))]
			};
		}),
		edges: edges.map((edge) => {
			const found = onEdge(edge.id);
			return {
				...edge,
				status: found.length ? 'error' : 'ok',
				messages: found.map(({ message }) => message)
			};
		}),
		general: diagnostics.filter(
			({ nodeId, edgeId }) =>
				!(nodeId !== undefined && nodeIds.has(nodeId)) &&
				!(edgeId !== undefined && edgeIds.has(edgeId))
		)
	};
}

/** The readable place of a diagnostic: node labels and port names, never internal IDs. */
export function readDiagnosticAddress(
	nodes: readonly GraphEditorNode[],
	edges: readonly GraphEditorEdge[],
	{ nodeId, edgeId, port }: GraphEditorDiagnostic
): string | undefined {
	const labelOf = (id: string) => nodes.find((node) => node.id === id)?.label ?? id;
	const edge = edgeId === undefined ? undefined : edges.find(({ id }) => id === edgeId);
	if (edge)
		return `${labelOf(edge.from.node)}.${edge.from.port} → ${labelOf(edge.to.node)}.${edge.to.port}`;
	if (nodeId === undefined) return edgeId;
	return port === undefined ? labelOf(nodeId) : `${labelOf(nodeId)}.${port}`;
}

type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

/**
 * The first view of a graph in a panel of the given size: the whole graph when it fits at a
 * readable zoom, otherwise its start, top left, at that zoom so node text stays legible.
 */
export function readStartViewport(bounds: Box, panel: Readonly<{ width: number; height: number }>) {
	const { fitPaddingPx: pad, readableZoom, maxZoom } = defaults;
	const room = (extent: number) => extent - 2 * pad;
	const fit = Math.min(room(panel.width) / bounds.width, room(panel.height) / bounds.height);
	const zoom = Math.max(Math.min(fit, maxZoom), readableZoom);
	const place = (start: number, extent: number, size: number) =>
		extent * zoom <= room(size) ? (size - extent * zoom) / 2 - start * zoom : pad - start * zoom;
	return {
		x: place(bounds.x, bounds.width, panel.width),
		y: place(bounds.y, bounds.height, panel.height),
		zoom
	};
}

/** The nodes a node feeds, directly or through other nodes, along the given edges. */
function readDownstream(edges: readonly GraphEditorEdge[], start: string): Set<string> {
	const reached = new Set([start]);
	const queue = [start];
	for (let node = queue.pop(); node !== undefined; node = queue.pop())
		for (const edge of edges)
			if (edge.from.node === node && !reached.has(edge.to.node)) {
				reached.add(edge.to.node);
				queue.push(edge.to.node);
			}
	return reached;
}

/** The nodes and ports at both ends of a wire, when they all exist. */
function readWireEnds(
	nodes: readonly GraphEditorNode[],
	from: GraphEditorEndpoint,
	to: GraphEditorEndpoint
) {
	const source = nodes.find(({ id }) => id === from.node);
	const target = nodes.find(({ id }) => id === to.node);
	const output = source?.outputs.find(({ name }) => name === from.port);
	const input = target?.inputs.find(({ name }) => name === to.port);
	return source && target && output && input ? { source, target, output, input } : undefined;
}

/** Whether a wire may run from an output to an input, or the readable reason it may not: the
 * ports must exist, their kinds must agree where both declare one, a node cannot feed itself and
 * no wire may close a loop. The wire that already writes the input, and the wire being moved,
 * are replaced and so do not count. */
export function readConnectionIssue(
	nodes: readonly GraphEditorNode[],
	edges: readonly GraphEditorEdge[],
	from: GraphEditorEndpoint,
	to: GraphEditorEndpoint,
	moving?: string
): string | undefined {
	const ends = readWireEnds(nodes, from, to);
	if (!ends) return 'Connect an output to an input.';
	const { source, target, output, input } = ends;
	if (source === target) return `${source.label} cannot feed itself.`;
	if (output.kind && input.kind && output.kind !== input.kind)
		return `${input.name} takes ${input.kind}, but ${output.name} gives ${output.kind}.`;
	const replaced = (edge: GraphEditorEdge) =>
		edge.id === moving || (edge.to.node === to.node && edge.to.port === to.port);
	if (
		readDownstream(
			edges.filter((edge) => !replaced(edge)),
			to.node
		).has(from.node)
	)
		return `${source.label} already depends on ${target.label}; this wire would close a loop.`;
	return undefined;
}
