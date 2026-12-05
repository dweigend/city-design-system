import type { GraphDoc, GraphEdge, GraphNode } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	worldBodyFrame,
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters,
	type PortRef
} from '../../domain/module-body';
import { bodySupportOp } from './body-support';
import { bodySpanOp } from './body-span';
import {
	readConnectionKey,
	type SpanParameters,
	type SupportParameters
} from '../../domain/module-connection';
import { bodyInsertOp } from './body-insert';
import { bodyShellOp } from './body-shell';
import type { BodyModelNode } from './body-model';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';
type PlacementLayout = Readonly<{
	frames?: readonly BodyFrameParameters[];
	placements: readonly BodyPlacementParameters[];
}>;
type PlacementEdits = Readonly<{
	frames?: readonly BodyFrameParameters[];
	placements?: readonly (Pick<BodyPlacementParameters, 'body'> &
		Partial<BodyPlacementParameters>)[];
}>;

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
const shellNodeId = (body: string) => encodeKey([bodyShellOp.id, 'body', body]);
const insertNodeId = (guest: string) => encodeKey([bodyInsertOp.id, 'guest', guest]);
const supportNodeId = (params: SupportParameters) =>
	encodeKey([bodySupportOp.id, readConnectionKey([params.seat, params.bearing])]);
const spanNodeId = (params: SpanParameters) =>
	encodeKey([bodySpanOp.id, readConnectionKey(params.ends)]);
const placementNodeId = (body: string) => encodeKey([bodyPlacementOp.id, 'body', body]);
const stateEdge = (from: string, to: string): GraphEdge => ({
	id: encodeKey([to, 'state']),
	from: { node: from, port: 'state' },
	to: { node: to, port: 'state' }
});

function isPortRef(value: unknown): value is PortRef {
	if (!value || typeof value !== 'object') return false;
	const { module, socket } = value as Partial<PortRef>;
	return typeof module === 'string' && typeof socket === 'string';
}

function generatedAttachment(id: string, op: string, params: unknown) {
	if (op === bodySpanOp.id) {
		const value = params as SpanParameters | undefined;
		return (
			Array.isArray(value?.ends) &&
			value.ends.length === 2 &&
			value.ends.every(isPortRef) &&
			id === spanNodeId(value)
		);
	}
	if (op === bodySupportOp.id) {
		const value = params as SupportParameters | undefined;
		return (
			value && isPortRef(value.seat) && isPortRef(value.bearing) && id === supportNodeId(value)
		);
	}
	return false;
}

/** Adds or replaces the ordered placement chain on the shared architecture pipeline.
 * An empty list restores the original adapter unless the document consumes published geometry. */
export function createBodyPlacementDoc(
	doc: GraphDoc,
	placements: readonly BodyPlacementParameters[],
	frames: readonly BodyFrameParameters[] = [],
	inserts: readonly BodyInsertParameters[] = [],
	spans: readonly SpanParameters[] = [],
	supports: readonly SupportParameters[] = [],
	shells: readonly BodyShellParameters[] = []
): GraphDoc {
	const replaced = new Set(
		doc.nodes.flatMap(({ id, op, params }) => {
			const body = (params as PlacementParams | undefined)?.body;
			const frame = (params as FrameParams | undefined)?.frame;
			const guest = (params as BodyInsertParameters | undefined)?.guest;
			const shell = (params as BodyShellParameters | undefined)?.body;
			return id === stateId ||
				id === placedId ||
				generatedAttachment(id, op, params) ||
				(op === bodyInsertOp.id && typeof guest === 'string' && id === insertNodeId(guest)) ||
				(op === bodyShellOp.id && typeof shell === 'string' && id === shellNodeId(shell)) ||
				(op === bodyFrameOp.id && typeof frame === 'string' && id === frameNodeId(frame)) ||
				(op === bodyPlacementOp.id && typeof body === 'string' && id === placementNodeId(body))
				? [id]
				: [];
		})
	);
	if (
		!placements.length &&
		!frames.length &&
		!inserts.length &&
		!spans.length &&
		!supports.length &&
		!shells.length &&
		!replaced.size
	)
		return doc;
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
		...shells.map((params): BodyModelNode => ({
			id: shellNodeId(params.body),
			op: bodyShellOp.id,
			params: { ...params, version: 'body-model/1' }
		})),
		...inserts.map((params): BodyModelNode => ({
			id: insertNodeId(params.guest),
			op: bodyInsertOp.id,
			params: { ...params, version: 'body-model/1' }
		})),
		...spans.map((params): BodyModelNode => ({
			id: spanNodeId(params),
			op: bodySpanOp.id,
			params: { ...params, version: 'body-model/1' }
		})),
		...supports.map((params): BodyModelNode => ({
			id: supportNodeId(params),
			op: bodySupportOp.id,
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
			...chain
				.filter(
					({ op }) => op === bodySpanOp.id || op === bodySupportOp.id || op === bodyShellOp.id
				)
				.map(({ id }) => link(id)),
			...path.slice(1).map((id, index) => stateEdge(path[index], id))
		],
		outputs: {
			...outputs,
			bodies: { node: placedId, port: 'bodies' },
			geometry: { node: placedId, port: 'geometry' }
		}
	};
}

function readPlacementChain(doc: GraphDoc) {
	const publishes = doc.nodes.filter(({ op }) => op === placedSiteOp.id);
	const byId = new Map(doc.nodes.map((node) => [node.id, node]));
	const stateWires = new Map(
		doc.edges.filter(({ to }) => to.port === 'state').map((edge) => [edge.to.node, edge])
	);
	const publication =
		publishes.find(({ id }) => id === doc.outputs.bodies?.node) ??
		publishes.find(({ id }) => id === doc.outputs.geometry?.node) ??
		(publishes.length === 1 ? publishes[0] : undefined);
	const chain: GraphNode[] = [];
	const seen = new Set([publication?.id]);
	let node = publication;
	while (node) {
		const source = stateWires.get(node.id)?.from.node;
		if (source === undefined || seen.has(source)) break;
		seen.add(source);
		node = byId.get(source);
		if (node) chain.unshift(node);
	}
	return { chain, publication, stateWires };
}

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

function readInput<T>(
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

function layoutEdits(node?: GraphNode): Required<PlacementEdits> {
	const params = node?.params as PlacementEdits | undefined;
	return {
		placements: Array.isArray(params?.placements)
			? params.placements.filter(
					(entry: Pick<BodyPlacementParameters, 'body'>) => typeof entry?.body === 'string'
				)
			: [],
		frames: Array.isArray(params?.frames)
			? params.frames.filter((entry: BodyFrameParameters) => typeof entry?.frame === 'string')
			: []
	};
}

function isSharedFrame(
	doc: GraphDoc,
	body: string,
	frame: string,
	results?: Readonly<Record<string, unknown>>,
	layoutOp?: string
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
					readInput<BodyShellParameters>(doc, node, 'shell', results)?.frame) === frame
			);
		if (op !== layoutOp) return false;
		const edits = layoutEdits(node);
		const layout = readInput<PlacementLayout>(doc, node, 'layout', results);
		return (
			[...(layout?.frames ?? []), ...edits.frames].some(({ parent }) => parent === frame) ||
			[...(layout?.placements ?? []), ...edits.placements].some(
				(entry) => entry.body !== body && entry.frame === frame
			)
		);
	});
}

/** Reads the addressed body's explicit or layout-local inspector edits. */
export function readBodyPlacementEdit(
	doc: GraphDoc,
	body: string,
	results?: Readonly<Record<string, unknown>>,
	layoutOp?: string
) {
	const { chain } = readPlacementChain(doc);
	const layoutNode = chain.find(({ op }) => op === layoutOp);
	const edits = layoutEdits(layoutNode);
	const layout = layoutNode && readInput<PlacementLayout>(doc, layoutNode, 'layout', results);
	const placement = {
		...bodyPlacementDefaults,
		...layout?.placements.find((entry) => entry.body === body),
		...edits.placements.find((entry) => entry.body === body),
		...readPlacementNode(chain, body)?.params,
		body
	};
	return {
		placement,
		frame:
			readFrameNode(chain, placement.frame)?.params ??
			edits.frames.find(({ frame }) => frame === placement.frame) ??
			layout?.frames?.find(({ frame }) => frame === placement.frame)
	};
}

function replaceByKey<T>(entries: readonly T[], next: T, matches: (entry: T) => boolean) {
	return entries.some(matches)
		? entries.map((entry) => (matches(entry) ? next : entry))
		: [...entries, next];
}

/** Edits the placement feeding the body publication, keeping existing attachments and outputs. */
export function createEditedPlacementDoc(
	doc: GraphDoc,
	body: string,
	change: Partial<Omit<BodyPlacementParameters, 'body'>>,
	frame?: BodyFrameParameters,
	results?: Readonly<Record<string, unknown>>,
	layoutOp?: string
): GraphDoc {
	if (frame && isSharedFrame(doc, body, frame.frame, results, layoutOp)) {
		const ownFrame = encodeKey([frame.frame, 'body-edit', body]);
		frame = { ...frame, frame: ownFrame };
		change = { ...change, frame: ownFrame };
	}
	const { chain, publication, stateWires } = readPlacementChain(doc);
	const current = readPlacementNode(chain, body);
	const layoutNode = chain.find(({ op }) => op === layoutOp);
	if (!current && layoutNode) {
		const params = layoutEdits(layoutNode);
		const matches = (entry: { body: string }) => entry.body === body;
		const placements = params.placements;
		const next = { ...placements.find(matches), ...change, body };
		return {
			...doc,
			nodes: doc.nodes.map((node) =>
				node === layoutNode
					? {
							...node,
							params: {
								...(layoutNode.params as object | undefined),
								placements: replaceByKey(placements, next, matches),
								...(frame && {
									frames: replaceByKey(params.frames, frame, (entry) => entry.frame === frame.frame)
								})
							}
						}
					: node
			)
		};
	}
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

	const existingFrame = frame && readFrameNode(chain, frame.frame);
	const additions: GraphNode[] = [];
	if (frame && !existingFrame)
		additions.push({
			id: frameNodeId(frame.frame),
			op: bodyFrameOp.id,
			params: { ...frame, version: 'body-model/1' }
		});
	if (!current) additions.push({ id: placementNodeId(body), op: bodyPlacementOp.id, params });
	const nodes = doc.nodes.map((node) => {
		if (node === current) return { ...node, params };
		if (node === existingFrame) return { ...node, params: { ...existingFrame.params, ...frame } };
		return node;
	});
	if (!additions.length) return { ...doc, nodes };

	const boundary =
		current ??
		chain.find(
			({ op }) => op !== bodyStateOp.id && op !== bodyFrameOp.id && op !== bodyPlacementOp.id
		) ??
		publication;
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
