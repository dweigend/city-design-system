import type { GraphDoc } from '../../core/dataflow';
import type { BodyModelNode } from './body-model';

type Writer = Readonly<{ id: string; bodies: readonly string[] }>;

function readWrite({ op, id, params }: GraphDoc['nodes'][number]): Writer | undefined {
	if (!params || typeof params !== 'object') return undefined;
	if (op === 'body-insert') {
		const { guest, hosts } = params as Extract<BodyModelNode, { op: 'body-insert' }>['params'];
		if (typeof guest !== 'string' || !Array.isArray(hosts)) return undefined;
		return {
			id,
			bodies: [
				guest,
				...hosts.flatMap((entry) => (typeof entry?.body === 'string' ? [entry.body] : []))
			]
		};
	}
	if (op === 'body-placement' && 'body' in params && typeof params.body === 'string')
		return { id, bodies: [params.body] };
}

export function readUnorderedInsert(doc: GraphDoc) {
	if (
		![doc?.nodes, doc?.edges].every(Array.isArray) ||
		!doc.nodes.some((node) => node?.op === 'body-insert')
	)
		return undefined;
	const writers = doc.nodes.flatMap((node) => (node ? (readWrite(node) ?? []) : []));
	const chain = new Map(
		doc.edges.flatMap((edge) =>
			edge?.from?.port === 'state' && edge?.to?.port === 'state'
				? [[edge.to.node, edge.from.node]]
				: []
		)
	);
	const ancestors = (id: string) => {
		const seen = new Set<string>();
		let previous = chain.get(id);
		while (previous !== undefined && !seen.has(previous)) {
			seen.add(previous);
			previous = chain.get(previous);
		}
		return seen;
	};
	for (const [index, a] of writers.entries()) {
		const before = ancestors(a.id);
		for (const b of writers.slice(index + 1)) {
			const shared = a.bodies.find((body) => b.bodies.includes(body));
			if (shared && !before.has(b.id) && !ancestors(b.id).has(a.id))
				return {
					code: 'invalid-parameters' as const,
					nodeId: b.id,
					message: `Unordered body writers ${a.id} and ${b.id} for ${shared}`
				};
		}
	}
}
