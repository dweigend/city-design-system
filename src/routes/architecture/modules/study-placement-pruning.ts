import type { Endpoint, GraphDoc, GraphNode } from '../../../lib/core/dataflow';
import type { Occupancy } from '../../../lib/domain/module-body';

function parameter(node: GraphNode, key: string): string | undefined {
	if (!node.params || typeof node.params !== 'object') return;
	const value = (node.params as Record<string, unknown>)[key];
	return typeof value === 'string' ? value : undefined;
}

function stalePlacements(doc: GraphDoc, previous: GraphDoc, lost: ReadonlySet<string>) {
	const authored = new Map(
		previous.nodes
			.filter(({ op }) => op === 'body-placement')
			.map((node) => [node.id, parameter(node, 'body')])
	);
	return doc.nodes.filter((node) => {
		if (node.op !== 'body-placement') return false;
		const body = parameter(node, 'body');
		return body !== undefined && lost.has(body) && authored.get(node.id) === body;
	});
}

function addOrphanFrames(doc: GraphDoc, stale: readonly GraphNode[], removed: Set<string>) {
	const frames = new Map(
		doc.nodes.flatMap((node) => {
			const frame = parameter(node, 'frame');
			return node.op === 'body-frame' && frame ? [[frame, node] as const] : [];
		})
	);
	const candidates = stale.flatMap((node) => parameter(node, 'frame') ?? []);

	// Walk toward the parents as frames become orphaned. A frame shared by a surviving
	// placement, shell or child keeps its definition.
	for (const frame of candidates) {
		const definition = frames.get(frame);
		if (!definition || removed.has(definition.id)) continue;
		const used = doc.nodes.some(
			(node) =>
				node !== definition &&
				!removed.has(node.id) &&
				(parameter(node, 'frame') === frame || parameter(node, 'parent') === frame)
		);
		if (used) continue;
		removed.add(definition.id);
		const parent = parameter(definition, 'parent');
		if (parent) candidates.push(parent);
	}
}

function bypassStateNodes(doc: GraphDoc, removed: ReadonlySet<string>): GraphDoc {
	const predecessor = new Map(
		doc.edges.filter(({ to }) => to.port === 'state').map(({ from, to }) => [to.node, from])
	);
	function bypass(end: Endpoint): Endpoint | undefined {
		const visited = new Set<string>();
		let source: Endpoint | undefined = end;
		while (source && removed.has(source.node)) {
			if (source.port !== 'state' || visited.has(source.node)) return;
			visited.add(source.node);
			source = predecessor.get(source.node);
		}
		return source;
	}
	return {
		...doc,
		nodes: doc.nodes.filter(({ id }) => !removed.has(id)),
		inputs: doc.inputs?.filter(({ to }) => !removed.has(to.node)),
		edges: doc.edges.flatMap((edge) => {
			const from = bypass(edge.from);
			return from && !removed.has(edge.to.node) ? [{ ...edge, from }] : [];
		}),
		outputs: Object.fromEntries(
			Object.entries(doc.outputs).flatMap(([name, end]) => {
				const from = bypass(end);
				return from ? [[name, from]] : [];
			})
		)
	};
}

/** Removes previously occupied placement owners lost in an edit and their unused frames.
 * Splices their state edges in place so unrelated operations, positions and wiring survive. */
export function pruneStudyPlacements(
	doc: GraphDoc,
	previous: GraphDoc,
	before: Occupancy,
	after: Occupancy
): GraphDoc {
	const lost = new Set(before.values());
	for (const owner of after.values()) lost.delete(owner);
	if (!lost.size) return doc;

	const stale = stalePlacements(doc, previous, lost);
	if (!stale.length) return doc;
	const removed = new Set(stale.map(({ id }) => id));
	addOrphanFrames(doc, stale, removed);
	return bypassStateNodes(doc, removed);
}
