import type { GraphDoc, GraphEdge, GraphNode, Op } from '../../core/dataflow';

// Operations with graph-supplied addresses declare all possible targets at preflight.
type Bodies = readonly string[] | 'all';
type Access = Readonly<{ reads: Bodies; writes: Bodies }>;
export type BodyOperation<I, O, P> = Op<I, O, P> &
	Readonly<{
		bodyAccess: (params: unknown) => Access;
	}>;

export function bodyKeys(...values: unknown[]): string[] {
	return values.filter((value): value is string => typeof value === 'string');
}

export function readBodyWriterConflict(
	doc: GraphDoc,
	readAccess: (node: GraphNode) => Access | undefined
) {
	if (!Array.isArray(doc?.nodes) || !Array.isArray(doc?.edges)) return;
	const writers = doc.nodes.flatMap((node: GraphNode) => {
		const access = node && readAccess(node);
		return access?.writes.length ? [{ id: node.id, writes: access.writes }] : [];
	});
	const predecessor = new Map(
		doc.edges.flatMap((edge: GraphEdge) =>
			edge?.from?.port === 'state' && edge?.to?.port === 'state'
				? [[edge.to.node, edge.from.node]]
				: []
		)
	);
	const ancestors = (id: string) => {
		const seen = new Set<string>();
		let previous = predecessor.get(id);
		while (previous !== undefined && !seen.has(previous)) {
			seen.add(previous);
			previous = predecessor.get(previous);
		}
		return seen;
	};
	const ordered = writers.map(({ id }) => ancestors(id));
	for (const [index, a] of writers.entries()) {
		for (let next = index + 1; next < writers.length; next++) {
			const b = writers[next];
			if (ordered[index].has(b.id) || ordered[next].has(a.id)) continue;
			const shared =
				a.writes === 'all'
					? b.writes === 'all'
						? 'a dynamically addressed body'
						: b.writes[0]
					: a.writes.find((body) => b.writes === 'all' || b.writes.includes(body));
			if (shared !== undefined)
				return {
					code: 'invalid-parameters' as const,
					nodeId: b.id,
					message: `Unordered body writers ${a.id} and ${b.id} for ${shared}`
				};
		}
	}
}
