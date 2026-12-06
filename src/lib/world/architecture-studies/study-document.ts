import type { GraphDoc } from '../../core/dataflow';

function upstreamNodes(doc: GraphDoc, ends: Iterable<{ node: string }>): ReadonlySet<string> {
	const live = new Set([...ends].map(({ node }) => node));
	for (let grew = true; grew;) {
		grew = false;
		for (const { from, to } of doc.edges)
			if (live.has(to.node) && !live.has(from.node)) {
				live.add(from.node);
				grew = true;
			}
	}
	return live;
}

function filterGraph(doc: GraphDoc, live: ReadonlySet<string>): GraphDoc {
	return {
		...doc,
		nodes: doc.nodes.filter(({ id }) => live.has(id)),
		edges: doc.edges.filter(({ from, to }) => live.has(from.node) && live.has(to.node)),
		inputs: (doc.inputs ?? []).filter(({ to }) => live.has(to.node))
	};
}

/** The nodes that feed one named output, with only their wires and inputs. */
export function readUpstreamDoc(doc: GraphDoc, output: string): GraphDoc | undefined {
	const end = doc.outputs[output];
	if (!end) return undefined;
	return { ...filterGraph(doc, upstreamNodes(doc, [end])), outputs: { [output]: end } };
}

/** The nodes that feed at least one named output of the document. */
export function readLiveNodes(doc: GraphDoc): ReadonlySet<string> {
	return upstreamNodes(doc, Object.values(doc.outputs));
}

/** The document without the nodes that feed no output. A node added in the editor stays out of
 * the run until it is wired toward a result, so the rest of the study keeps working. */
export function readLiveDoc(doc: GraphDoc): GraphDoc {
	const live = readLiveNodes(doc);
	return live.size === doc.nodes.length ? doc : filterGraph(doc, live);
}

export function executionDoc(doc: GraphDoc) {
	const live = readLiveDoc(doc);
	const nodes = live.nodes.map((node) => ({ ...node, position: undefined }));
	return { ...live, nodes };
}

/** Identifies the evaluation document, ignoring node positions in the editor. */
export function readExecutionKey(doc: GraphDoc) {
	return JSON.stringify(executionDoc(doc));
}
