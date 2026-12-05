import type { GraphDoc, GraphEdge } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import type { BodyPlacementParameters } from '../../domain/module-body';
import type { BodyModelNode } from './body-model';
import { bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];

const occupiedId = 'occupied-site';
const stateId = bodyStateOp.id;
const placedId = placedSiteOp.id;
const sitePorts = ['connectionSite', 'structureSite'];
const publishedPorts = ['bodies', 'geometry'];

function needsPublishedSite(doc: GraphDoc, replaced: ReadonlySet<string>) {
	const isPublished = ({ node, port }: GraphEdge['from']) =>
		node === placedId && publishedPorts.includes(port);
	return (
		doc.edges.some(({ from, to }) => isPublished(from) && !replaced.has(to.node)) ||
		Object.entries(doc.outputs).some(([name, end]) => isPublished(end) && name !== end.port)
	);
}
const placementNodeId = (body: string) => encodeKey([bodyPlacementOp.id, 'body', body]);
const stateEdge = (from: string, to: string): GraphEdge => ({
	id: encodeKey([to, 'state']),
	from: { node: from, port: 'state' },
	to: { node: to, port: 'state' }
});

/** Adds or replaces the ordered placement chain on the shared architecture pipeline.
 * An empty list restores the original adapter unless the document consumes published geometry. */
export function createBodyPlacementDoc(
	doc: GraphDoc,
	placements: readonly BodyPlacementParameters[]
): GraphDoc {
	const replaced = new Set(
		doc.nodes.flatMap(({ id, op, params }) => {
			const body = (params as PlacementParams | undefined)?.body;
			return id === stateId ||
				id === placedId ||
				(op === bodyPlacementOp.id && typeof body === 'string' && id === placementNodeId(body))
				? [id]
				: [];
		})
	);
	if (!placements.length && !replaced.size) return doc;
	const chain: BodyModelNode[] = placements.map((params) => {
		const id = placementNodeId(params.body);
		const position = doc.nodes.find((node) => node.id === id)?.position;
		return {
			id,
			op: bodyPlacementOp.id,
			params: { ...params, version: 'body-model/1' },
			...(position && { position })
		};
	});
	const keepPublished = chain.length > 0 || needsPublishedSite(doc, replaced);
	const finalSite = keepPublished ? placedId : occupiedId;
	const routeSite = (endpoint: GraphEdge['from']) =>
		(endpoint.node === occupiedId || endpoint.node === placedId) &&
		sitePorts.includes(endpoint.port)
			? { ...endpoint, node: finalSite }
			: endpoint;
	const edges = doc.edges
		.filter(
			({ from, to }) =>
				!replaced.has(to.node) && (!replaced.has(from.node) || from.node === placedId)
		)
		.map((edge) => ({ ...edge, from: routeSite(edge.from) }));
	const outputs = Object.fromEntries(
		Object.entries(doc.outputs)
			.filter(
				([, end]) =>
					!replaced.has(end.node) ||
					(end.node === placedId && (keepPublished || sitePorts.includes(end.port)))
			)
			.map(([name, end]) => [name, routeSite(end)])
	);
	const nodes = doc.nodes.filter(({ id }) => !replaced.has(id));
	if (!keepPublished) return { ...doc, nodes, edges, outputs };

	const link = (to: string): GraphEdge => ({
		id: encodeKey([to, 'site']),
		from: { node: occupiedId, port: 'structureSite' },
		to: { node: to, port: 'site' }
	});
	const path = [stateId, ...chain.map(({ id }) => id), placedId];
	return {
		...doc,
		nodes: [
			...nodes,
			{ id: stateId, op: bodyStateOp.id },
			...chain,
			{ id: placedId, op: placedSiteOp.id }
		],
		edges: [
			...edges,
			link(stateId),
			link(placedId),
			...path.slice(1).map((id, index) => stateEdge(path[index], id))
		],
		outputs: {
			...outputs,
			bodies: { node: placedId, port: 'bodies' },
			geometry: { node: placedId, port: 'geometry' }
		}
	};
}
