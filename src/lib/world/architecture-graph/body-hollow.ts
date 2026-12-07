import { hollowKinds, type HollowParameters } from './physical-parameters';
import { prismBayAxis } from './prism-opening';
import { buildPrismCut } from '../../domain/module-body';
import { bodyKeys, type BodyOperation } from './body-access';
import type { BodyModelGeometry } from './body-model';
import type { BodyState } from './body-state';
import {
	applyPhysicalChange,
	bodyModelVersion,
	physicalInvalid,
	physicalPorts,
	type Versioned
} from './physical-body-ops';

function validateHollowUse({ cut, kind }: HollowParameters) {
	if (!cut || !hollowKinds.includes(kind))
		throw new RangeError('Hollow requires a declared use and cutter');
	if (kind === 'recess' && cut.mode !== 'sink')
		throw new RangeError('A recess requires a blind cut');
	if (kind !== 'court' && kind !== 'recess' && cut.mode !== 'pierce')
		throw new RangeError(`A ${kind} requires a through cut`);
}

function hollow(state: BodyState, params: HollowParameters, operation: string): BodyState {
	validateHollowUse(params);
	const { body, cut, kind } = params;
	const host = state.bodies.find(({ id }) => id === body);
	if (!host || state.sinkMaterials?.some(({ id }) => id === body))
		throw new RangeError(`Unknown or box-cut hollow host ${body}`);
	const result = buildPrismCut(host, cut, operation);
	const openings = result.openings.map(
		({ id, face, rimM }): BodyModelGeometry['openings'][number] => ({
			id,
			host: { body, face },
			kind,
			rimM,
			bayAxisM: prismBayAxis(rimM),
			group: operation
		})
	);
	return {
		...state,
		bodies: state.bodies.map((entry) => (entry === host ? result.body : entry)),
		openings: [...(state.openings ?? []), ...openings],
		cutPorts: [...(state.cutPorts ?? []), ...result.cutPorts]
	};
}

export const bodyHollowOp = {
	id: 'body-hollow' as const,
	version: '1',
	...physicalPorts,
	bodyAccess(params) {
		const bodies = bodyKeys((params as Partial<HollowParameters> | undefined)?.body);
		return { reads: bodies, writes: bodies };
	},
	run: () => physicalInvalid('Hollow requires its cutting node address'),
	runWithContext(state, params, { runKey }) {
		if (params?.version !== bodyModelVersion)
			return physicalInvalid('Expected body hollow parameters');
		return applyPhysicalChange(() => hollow(state, params, runKey.nodeId));
	}
} satisfies BodyOperation<BodyState, BodyState, Versioned<HollowParameters>>;
