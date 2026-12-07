import {
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters,
	type PortRef
} from '../../domain/module-body';
import type { GraphDoc, GraphEdge, GraphNode } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	readConnectionKey,
	type SpanParameters,
	type SupportParameters
} from '../../domain/module-connection';
import { parentFirst } from './placement-frames';
import { bodySupportOp } from './body-support';
import { bodySpanOp } from './body-span';
import { bodyInsertOp } from './body-insert';
import { bodyShellOp } from './body-shell';
import type { BodyExtensionNode, BodyModelNode } from './body-model';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';
export type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
export type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];
export const frameNodeId = (frame: string) => encodeKey([bodyFrameOp.id, 'frame', frame]);

export const occupiedId = 'occupied-site';
export const stateId = bodyStateOp.id;
export const placedId = placedSiteOp.id;
export const shellNodeId = (body: string) => encodeKey([bodyShellOp.id, 'body', body]);
export const insertNodeId = (guest: string) => encodeKey([bodyInsertOp.id, 'guest', guest]);
export const supportNodeId = (params: SupportParameters) =>
	encodeKey([bodySupportOp.id, readConnectionKey([params.seat, params.bearing])]);
export const spanNodeId = (params: SpanParameters) =>
	encodeKey([bodySpanOp.id, readConnectionKey(params.ends)]);
export const placementNodeId = (body: string) => encodeKey([bodyPlacementOp.id, 'body', body]);
export const stateEdge = (from: string, to: string): GraphEdge => ({
	id: encodeKey([to, 'state']),
	from: { node: from, port: 'state' },
	to: { node: to, port: 'state' }
});

export function readPlacementChain(doc: GraphDoc, publicationId?: string) {
	const publishes = doc.nodes.filter(({ op }) => op === placedSiteOp.id);
	const byId = new Map(doc.nodes.map((node) => [node.id, node]));
	const stateWires = new Map(
		doc.edges.filter(({ to }) => to.port === 'state').map((edge) => [edge.to.node, edge])
	);
	const publication =
		publicationId === undefined
			? readPublication(doc, publishes)
			: publishes.find(({ id }) => id === publicationId);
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

export function buildPlacementChain(
	doc: GraphDoc,
	placements: readonly BodyPlacementParameters[],
	frames: readonly BodyFrameParameters[],
	inserts: readonly BodyInsertParameters[],
	spans: readonly SpanParameters[],
	supports: readonly SupportParameters[],
	shells: readonly BodyShellParameters[],
	extensions: readonly BodyExtensionNode[]
) {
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
		})),
		...extensions
	];
	return chain.map((node) => {
		const position = doc.nodes.find(({ id }) => id === node.id)?.position;
		return position ? { ...node, position } : node;
	});
}

function readPublication(doc: GraphDoc, publishes: readonly GraphNode[]) {
	return (
		publishes.find(({ id }) => id === doc.outputs.bodies?.node) ??
		publishes.find(({ id }) => id === doc.outputs.geometry?.node) ??
		(publishes.length === 1 ? publishes[0] : undefined)
	);
}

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

function matchesId(id: string, value: unknown, key: (value: string) => string) {
	return typeof value === 'string' && id === key(value);
}

function isGeneratedPlacement({ id, op, params }: GraphNode) {
	const source = params as { body?: unknown; frame?: unknown; guest?: unknown } | undefined;
	switch (op) {
		case bodyInsertOp.id:
			return matchesId(id, source?.guest, insertNodeId);
		case bodyShellOp.id:
			return matchesId(id, source?.body, shellNodeId);
		case bodyFrameOp.id:
			return matchesId(id, source?.frame, frameNodeId);
		case bodyPlacementOp.id:
			return matchesId(id, source?.body, placementNodeId);
		default:
			return generatedAttachment(id, op, params);
	}
}

export function readReplacedChain(doc: GraphDoc) {
	const { chain, publication, stateWires } = readPlacementChain(doc, placedId);
	const [root, first = publication] = chain;
	const stateEntry = root ?? publication;
	const fromState = root?.op === bodyStateOp.id;
	const externalInput =
		!fromState &&
		stateEntry !== undefined &&
		doc.inputs?.some(({ to }) => to.node === stateEntry.id && to.port === 'state') === true;
	const incoming = fromState && root.id !== stateId && first ? stateWires.get(first.id) : undefined;
	const generated = doc.nodes.filter(
		(node) =>
			node.id === placedId ||
			(!incoming && !externalInput && node.id === stateId) ||
			isGeneratedPlacement(node)
	);
	const old = fromState ? chain.slice(1) : externalInput ? chain : [];
	const replaced = new Set([...old, ...generated].map(({ id }) => id));
	return { replaced, incoming, externalStateRoot: externalInput ? stateEntry.id : undefined };
}
