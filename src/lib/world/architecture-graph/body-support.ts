import { readBodyMaterials } from './body-materials';
import type { BodyOperation } from './body-access';
import { readPortIndex, readPortKey } from '../../domain/module-body';
import { readConnectionKey } from '../../domain/module-connection';
import { validateSpanSolid } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-placement';
import { readSpanAttachments } from './body-span';
import { resolveSpanSupport } from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-support' }>['params'];
type Input = Readonly<{ state: BodyState; site: StructureSite }>;

function supportKey({ seat, bearing }: Partial<Params>) {
	if (
		!seat?.module ||
		typeof seat.module !== 'string' ||
		!seat.socket ||
		typeof seat.socket !== 'string' ||
		!bearing?.module ||
		typeof bearing.module !== 'string' ||
		!bearing.socket ||
		typeof bearing.socket !== 'string'
	)
		return;
	return `support/${readConnectionKey([seat, bearing])}`;
}

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-support', message });

function applySupport({ state, site }: Input, params: Params, owner?: string) {
	const id = supportKey(params ?? {});
	if (params?.version !== 'body-model/1' || id === undefined)
		return invalid('Expected versioned support port addresses');
	const seat = readPortIndex(state.bodies).get(readPortKey(params.seat));
	if (!seat) return invalid('Support has a missing or rejected seat');
	if (state.supports?.some((support) => support.id === id)) return invalid('Duplicate support');
	const materials = readBodyMaterials(state);
	if (materials.some((solid) => !validateSpanSolid(solid)))
		return invalid('Support requires resolved convex clearance pieces');
	const result = resolveSpanSupport(
		id,
		seat,
		{ ...site, bodies: state.bodies },
		[...materials, ...readSpanAttachments(state)],
		params.bearing
	);
	if (typeof result === 'string') return invalid(result);
	return {
		ok: true as const,
		value: { ...state, supports: [...(state.supports ?? []), { ...result, owner: owner ?? id }] }
	};
}

export const bodySupportOp = {
	id: 'body-support' as const,
	bodyAccess: (params) => {
		const id = supportKey((params as Partial<Params> | undefined) ?? {});
		return { reads: 'all', writes: id ? [id] : [] };
	},
	version: '2',
	ports: { inputs: ['state', 'site'], outputs: ['state'] },
	portSpecs: {
		inputs: [
			{ name: 'state', kind: 'body-state' },
			{ name: 'site', kind: 'structure-site' }
		],
		outputs: [{ name: 'state', kind: 'body-state' }]
	},
	run: applySupport,
	runWithContext(input, params, { runKey }) {
		return applySupport(input, params, runKey.nodeId);
	}
} satisfies BodyOperation<Input, BodyState, Params>;
