import type { GraphDoc, GraphNode } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type BodyPlacementParameters,
	type BodyShellParameters
} from '../../domain/module-body';
import { bodyShellOp } from './body-shell';
import { bodySpanOp } from './body-span';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';
import type { BodyModelNode } from './body-model';
import {
	frameNodeId,
	placementNodeId,
	readPlacementChain,
	stateEdge,
	type FrameParams,
	type PlacementParams
} from './placement-chain';
import { createBodyPlacementDoc } from './placement-build';
export { createBodyPlacementDoc } from './placement-build';
export { readPlacementChain } from './placement-chain';

function readPlacementNode(chain: readonly GraphNode[], body: string) {
	return chain.find(
		(node): node is Extract<BodyModelNode, { op: 'body-placement' }> =>
			node.op === bodyPlacementOp.id &&
			(node.params as Partial<PlacementParams> | undefined)?.body === body
	);
}

function readFrameNode(chain: readonly GraphNode[], frame: string) {
	return chain.find(
		(node): node is Extract<BodyModelNode, { op: 'body-frame' }> =>
			node.op === bodyFrameOp.id &&
			(node.params as Partial<FrameParams> | undefined)?.frame === frame
	);
}

export function readPlacementInput<T>(
	doc: GraphDoc,
	node: GraphNode,
	port: string,
	results?: Readonly<Record<string, unknown>>
) {
	const endpoint = doc.edges.find(({ to }) => to.node === node.id && to.port === port)?.from;
	// The graph validates the source port's kind before returning results.
	return (
		endpoint &&
		(results?.[endpoint.node] as Readonly<Record<string, T>> | undefined)?.[endpoint.port]
	);
}

export function readFrameSharing(
	doc: GraphDoc,
	body: string,
	frame: string,
	results?: Readonly<Record<string, unknown>>
) {
	return doc.nodes.some((node) => {
		const { op, params } = node;
		if (op === bodyFrameOp.id) return (params as FrameParams | undefined)?.parent === frame;
		if (op === bodyPlacementOp.id) {
			const placement = params as PlacementParams | undefined;
			return placement?.frame === frame && placement.body !== body;
		}
		if (op === bodyShellOp.id)
			return (
				((params as BodyShellParameters | undefined)?.frame ??
					readPlacementInput<BodyShellParameters>(doc, node, 'shell', results)?.frame) === frame
			);
		return false;
	});
}

/** Reads the addressed body's explicit placement and frame. */
export function readBodyPlacementEdit(doc: GraphDoc, body: string, frame?: string) {
	const { chain } = readPlacementChain(doc);
	const explicit = readPlacementNode(chain, body)?.params;
	const placement = { ...bodyPlacementDefaults, ...explicit, body };
	return { placement, frame: readFrameNode(chain, frame ?? placement.frame)?.params, explicit };
}

/** Edits the placement feeding the body publication, keeping existing attachments and outputs. */
export function createEditedPlacementDoc(
	doc: GraphDoc,
	body: string,
	change: Partial<Omit<BodyPlacementParameters, 'body'>>,
	frame?: BodyFrameParameters,
	results?: Readonly<Record<string, unknown>>
): GraphDoc {
	if (frame && readFrameSharing(doc, body, frame.frame, results)) {
		const ownFrame = encodeKey([frame.frame, 'body-edit', body]);
		frame = { ...frame, frame: ownFrame };
		change = { ...change, frame: ownFrame };
	}
	const { chain, publication, stateWires } = readPlacementChain(doc);
	const current = readPlacementNode(chain, body);

	const params = {
		...bodyPlacementDefaults,
		...current?.params,
		...change,
		body,
		version: 'body-model/1'
	} as const;
	if (!publication) {
		if (doc.nodes.some(({ op }) => op === placedSiteOp.id || op === bodyStateOp.id)) return doc;
		return createBodyPlacementDoc(doc, [params], frame ? [frame] : []);
	}

	const { nodes, additions } = editPlacementNodes(doc, params, current, frame, chain);
	if (!additions.length) return { ...doc, nodes };
	const boundary = current ?? chain.find(isAttachment) ?? publication;
	return wirePlacementAdditions(doc, nodes, additions, boundary, stateWires);
}

function isAttachment({ op }: GraphNode) {
	return op !== bodyStateOp.id && op !== bodyFrameOp.id && op !== bodyPlacementOp.id;
}

function editPlacementNodes(
	doc: GraphDoc,
	params: PlacementParams,
	current: ReturnType<typeof readPlacementNode>,
	frame: BodyFrameParameters | undefined,
	chain: readonly GraphNode[]
) {
	const existingFrame = frame && readFrameNode(chain, frame.frame);
	const additions: GraphNode[] = [];
	if (frame && !existingFrame)
		additions.push({
			id: frameNodeId(frame.frame),
			op: bodyFrameOp.id,
			params: { ...frame, version: 'body-model/1' }
		});
	if (!current)
		additions.push({ id: placementNodeId(params.body), op: bodyPlacementOp.id, params });
	const nodes = doc.nodes.map((node) => {
		if (node === current) return { ...node, params };
		if (node === existingFrame) return { ...node, params: { ...existingFrame.params, ...frame } };
		return node;
	});
	return { nodes, additions };
}

function wirePlacementAdditions(
	doc: GraphDoc,
	nodes: readonly GraphNode[],
	additions: readonly GraphNode[],
	boundary: GraphNode,
	stateWires: ReturnType<typeof readPlacementChain>['stateWires']
): GraphDoc {
	const incoming = stateWires.get(boundary.id);
	if (!incoming) return doc;
	const last = additions[additions.length - 1].id;
	const spanSelector =
		boundary.op === bodySpanOp.id
			? doc.edges.find(({ to }) => to.node === boundary.id && to.port === 'span')?.from.node
			: undefined;
	const selectorWire = spanSelector && stateWires.get(spanSelector);
	const edges = doc.edges.map((edge) =>
		edge === incoming || (edge === selectorWire && edge.from.node === incoming.from.node)
			? { ...edge, from: { node: last, port: 'state' } }
			: edge
	);
	const path = [incoming.from.node, ...additions.map(({ id }) => id)];
	return {
		...doc,
		nodes: [...nodes, ...additions],
		edges: [...edges, ...additions.map(({ id }, index) => stateEdge(path[index], id))]
	};
}
