import type { GraphDoc, GraphEdge, GraphNode } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters
} from '../../domain/module-body';
import { bodySupportOp } from './body-support';
import { bodySpanOp } from './body-span';
import { type SpanParameters, type SupportParameters } from '../../domain/module-connection';
import { bodyShellOp } from './body-shell';
import type { BodyExtensionNode } from './body-model';
import { bodyStateOp, placedSiteOp } from './body-placement';
import {
	occupiedId,
	stateId,
	placedId,
	stateEdge,
	buildPlacementChain,
	readReplacedChain
} from './placement-chain';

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
function siteEdge(to: string): GraphEdge {
	return {
		id: encodeKey([to, 'site']),
		from: { node: occupiedId, port: 'structureSite' },
		to: { node: to, port: 'site' }
	};
}

function isChainEdge({ id, from, to }: GraphEdge, replaced: ReadonlySet<string>) {
	return (
		replaced.has(to.node) &&
		((replaced.has(from.node) && from.port === 'state' && to.port === 'state') ||
			(from.node === occupiedId && to.port === 'site' && id === siteEdge(to.node).id))
	);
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
	shells: readonly BodyShellParameters[] = [],
	extensions: readonly BodyExtensionNode[] = []
): GraphDoc {
	const chain = buildPlacementChain(
		doc,
		placements,
		frames,
		inserts,
		spans,
		supports,
		shells,
		extensions
	);
	return replacePlacementChain(doc, chain);
}

function replacePlacementChain(doc: GraphDoc, chain: readonly GraphNode[]) {
	const { replaced, incoming, externalStateRoot } = readReplacedChain(doc);
	if (!chain.length && !replaced.size) return doc;
	const keepPublished = chain.length > 0 || needsPublishedSite(doc, replaced);
	const base = retainPlacementWires(
		doc,
		replaced,
		chain,
		keepPublished,
		incoming,
		externalStateRoot
	);
	if (!keepPublished) return base;
	return publishChain(base, chain, incoming, externalStateRoot !== undefined);
}

function publishChain(
	doc: GraphDoc,
	chain: readonly GraphNode[],
	incoming?: GraphEdge,
	hasExternalState = false
): GraphDoc {
	const { nodes, edges, outputs } = doc;
	const addressedSites = new Set(
		[...edges, ...(doc.inputs ?? [])]
			.filter(({ to }) => to.port === 'site')
			.map(({ to }) => to.node)
	);
	const siteNodes = chain
		.filter(({ op }) => op === bodySpanOp.id || op === bodySupportOp.id || op === bodyShellOp.id)
		.map(({ id }) => id);

	const omitStateNode = incoming !== undefined || hasExternalState;
	const path = hasExternalState
		? [...chain.map(({ id }) => id), placedId]
		: [incoming?.from.node ?? stateId, ...chain.map(({ id }) => id), placedId];
	const stateWires = path
		.slice(1)
		.map((id, index) =>
			index === 0 && incoming?.to.node === id ? incoming : stateEdge(path[index], id)
		);
	return {
		...doc,
		nodes: [
			...nodes,
			...(omitStateNode ? [] : [{ id: stateId, op: bodyStateOp.id }]),
			...chain,
			{ id: placedId, op: placedSiteOp.id }
		],
		edges: [
			...edges,
			...[...(omitStateNode ? [] : [stateId]), placedId, ...siteNodes]
				.filter((id) => !addressedSites.has(id))
				.map(siteEdge),
			...stateWires
		],
		outputs: {
			...outputs,
			bodies: { node: placedId, port: 'bodies' },
			geometry: { node: placedId, port: 'geometry' }
		}
	};
}

function retainPlacementWires(
	doc: GraphDoc,
	replaced: ReadonlySet<string>,
	chain: readonly GraphNode[],
	keepPublished: boolean,
	incoming?: GraphEdge,
	externalStateRoot?: string
): GraphDoc {
	const previousSite = replaced.has(placedId) ? placedId : occupiedId;
	const finalSite = keepPublished ? placedId : occupiedId;
	const routeSite = (endpoint: GraphEdge['from']) =>
		endpoint.node === previousSite && sitePorts.includes(endpoint.port)
			? { ...endpoint, node: finalSite }
			: endpoint;
	const chainIds = new Set(chain.map(({ id }) => id));
	const removed = (id: string) =>
		replaced.has(id) && !chainIds.has(id) && id !== placedId && (id !== stateId || !keepPublished);
	const receivesInput = (id: string) => !removed(id) && (keepPublished || id !== placedId);
	const edges = doc.edges
		.filter(
			(edge) =>
				edge !== incoming &&
				receivesInput(edge.to.node) &&
				!removed(edge.from.node) &&
				!isChainEdge(edge, replaced)
		)
		.map((edge) => ({ ...edge, from: routeSite(edge.from) }));
	const outputs = Object.fromEntries(
		Object.entries(doc.outputs)
			.filter(
				([, end]) =>
					!removed(end.node) &&
					(end.node !== placedId || keepPublished || sitePorts.includes(end.port))
			)
			.map(([name, end]) => [name, routeSite(end)])
	);
	const nodes = doc.nodes.filter(({ id }) => !replaced.has(id) && !chainIds.has(id));
	const nextStateEntry = chain[0]?.id ?? placedId;
	const inputs = doc.inputs?.flatMap((input) => {
		if (
			externalStateRoot &&
			input.to.node === externalStateRoot &&
			input.to.port === 'state' &&
			keepPublished
		)
			return [{ ...input, to: { node: nextStateEntry, port: 'state' } }];
		return receivesInput(input.to.node) ? [input] : [];
	});
	return { ...doc, nodes, edges, outputs, ...(inputs && { inputs }) };
}
