import type { Op } from '../../core/dataflow';
import { readPortIndex, readPortKey } from '../../domain/module-body';
import { readConnectionKey } from '../../domain/module-connection';
import { validateSpanSolid } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-placement';
import { readSpanAttachments, readSpanMaterials } from './body-span';
import { resolveSpanSupport } from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-support' }>['params'];
const invalid = (message: string) => ({ ok: false as const, code: 'invalid-support', message });

export const bodySupportOp = {
	id: 'body-support' as const,
	version: '1',
	ports: { inputs: ['state', 'site'], outputs: ['state'] },
	portSpecs: {
		inputs: [
			{ name: 'state', kind: 'body-state' },
			{ name: 'site', kind: 'structure-site' }
		],
		outputs: [{ name: 'state', kind: 'body-state' }]
	},
	run({ state, site }, params) {
		if (
			params?.version !== 'body-model/1' ||
			!params.seat?.module ||
			!params.seat.socket ||
			!params.bearing?.module ||
			!params.bearing.socket
		)
			return invalid('Expected versioned support port addresses');
		const seat = readPortIndex(state.bodies).get(readPortKey(params.seat));
		if (!seat) return invalid('Support has a missing or rejected seat');
		const id = `support/${readConnectionKey([params.seat, params.bearing])}`;
		if (state.supports?.some((support) => support.id === id)) return invalid('Duplicate support');
		const materials = readSpanMaterials(state);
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
		return { ok: true, value: { ...state, supports: [...(state.supports ?? []), result] } };
	}
} satisfies Op<Readonly<{ state: BodyState; site: StructureSite }>, BodyState, Params>;
