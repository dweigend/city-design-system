import type { GraphDoc } from '../../core/dataflow';
import { required } from '../../core/invariant';
import { buildBodyFrame, worldBodyFrame } from '../../domain/module-body';
import {
	buildPolarFrames,
	type BodyModelGeometry,
	type BodyModelNode
} from '../architecture-graph';
import type { PresenceOperation } from './types';

const none = /* Exact arithmetic: no authored minimum margin. */ 0;
const oneMouth = /* Exact arithmetic: a blind opening has one mouth. */ 1;
const twoMouths = /* Exact arithmetic: a through opening has two mouths. */ 2;

function shape(node: BodyModelNode): PresenceOperation[] {
	const { id, op, params } = node;
	if (op === 'body-hollow')
		return [
			{
				id,
				kind: 'hollow',
				body: params.body,
				use: params.kind,
				ends: params.cut.mode === 'sink' ? oneMouth : twoMouths,
				marginM: params.cut.marginM ?? none
			}
		];
	if (op === 'body-ribbon' && params.thicknessM !== undefined)
		return [{ id, kind: 'ribbon', ...params, thicknessM: params.thicknessM }];
	if (op === 'body-polar')
		return [
			{
				id,
				kind: 'polar',
				frames: buildPolarFrames(params).map((frame) => buildBodyFrame(frame, worldBodyFrame))
			}
		];
	if (op === 'body-shell') return [{ id, kind: 'shell', body: params.body, core: params.core }];
	return [];
}

function attachment(
	node: BodyModelNode,
	physical: ReadonlyMap<string, string>,
	pierces: ReadonlyMap<string, string>
): PresenceOperation[] {
	const { id, op, params } = node;
	if (op === 'body-insert')
		return [{ id, kind: 'insert-intent', ...params, shell: pierces.get(id) }];
	if (op !== 'body-cantilever' && op !== 'body-suspend') return [];
	const body = params.seat.module;
	const bearing = required(physical.get(body), id);
	return op === 'body-suspend'
		? [{ id, kind: 'suspension', body, bearing }]
		: [
				{
					id,
					kind: 'cantilever',
					body,
					bearing,
					maxRatio: required(params.maxRatio, 'authored cantilever limit')
				}
			];
}

export function readTectonicPresence(
	doc: GraphDoc,
	geometry: BodyModelGeometry
): PresenceOperation[] {
	const physical = new Map(
		(geometry.physicalBearings ?? []).map(({ seat, id }) => [seat.module, id])
	);
	const pierces = new Map(geometry.pierces?.map(({ id, shell }) => [id, shell]));
	return [
		...(doc.nodes as readonly BodyModelNode[]).flatMap((node) => [
			...shape(node),
			...attachment(node, physical, pierces)
		]),
		...(geometry.pierces ?? []).map((pierce) => ({ kind: 'pierce' as const, ...pierce })),
		...(geometry.sinks ?? []).map((sink) => ({ kind: 'sink' as const, ...sink })),
		...(geometry.spanBearings ?? []).map((span) => ({
			kind: 'span' as const,
			body: span.id,
			...span
		}))
	];
}
