import type { GraphDoc, GraphEdge } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	worldBodyFrame,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters
} from '../../domain/module-body';
import { bodyInsertOp } from './body-insert';
import type { BodyModelNode } from './body-model';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];

type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];

const frameNodeId = (frame: string) => encodeKey([bodyFrameOp.id, 'frame', frame]);

function parentFirst(frames: readonly BodyFrameParameters[]) {
	const byId = new Map<string, BodyFrameParameters>();
	for (const frame of frames) {
		if (frame.frame === worldBodyFrame.frame || byId.has(frame.frame))
			throw new RangeError(`Duplicate frame ${frame.frame}`);
		byId.set(frame.frame, frame);
	}
	const ordered: BodyFrameParameters[] = [];
	const done = new Set([worldBodyFrame.frame]);
	const visiting = new Set<string>();
	const visit = (id: string) => {
		if (done.has(id)) return;
		if (visiting.has(id)) throw new RangeError(`Body frame cycle at ${id}`);
		const frame = byId.get(id);
		if (!frame) throw new RangeError(`Unknown parent frame ${id}`);
		visiting.add(id);
		visit(frame.parent);
		visiting.delete(id);
		done.add(id);
		ordered.push(frame);
	};
	for (const { frame } of frames) visit(frame);
	return ordered;
}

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
const insertNodeId = (guest: string) => encodeKey([bodyInsertOp.id, 'guest', guest]);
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
	placements: readonly BodyPlacementParameters[],
	frames: readonly BodyFrameParameters[] = [],
	inserts: readonly BodyInsertParameters[] = []
): GraphDoc {
	const replaced = new Set(
		doc.nodes.flatMap(({ id, op, params }) => {
			const body = (params as PlacementParams | undefined)?.body;
			const frame = (params as FrameParams | undefined)?.frame;
			const guest = (params as BodyInsertParameters | undefined)?.guest;
			return id === stateId ||
				id === placedId ||
				(op === bodyInsertOp.id && typeof guest === 'string' && id === insertNodeId(guest)) ||
				(op === bodyFrameOp.id && typeof frame === 'string' && id === frameNodeId(frame)) ||
				(op === bodyPlacementOp.id && typeof body === 'string' && id === placementNodeId(body))
				? [id]
				: [];
		})
	);
	if (!placements.length && !frames.length && !inserts.length && !replaced.size) return doc;
	const chain: BodyModelNode[] = [
		...parentFirst(frames).map((params): BodyModelNode => ({
			id: frameNodeId(params.frame),
			op: bodyFrameOp.id,
			params: { ...params, version: 'body-model/1' }
		})),
		...placements.map((params): BodyModelNode => ({
			id: placementNodeId(params.body),
			op: bodyPlacementOp.id,
			params: { ...params, version: 'body-model/1' }
		})),
		...inserts.map((params): BodyModelNode => ({
			id: insertNodeId(params.guest),
			op: bodyInsertOp.id,
			params: { ...params, version: 'body-model/1' }
		}))
	].map((node) => {
		const position = doc.nodes.find(({ id }) => id === node.id)?.position;
		return position ? { ...node, position } : node;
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
