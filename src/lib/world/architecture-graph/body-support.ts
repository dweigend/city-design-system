import { addPhysicalBearing } from './body-hanger';
import { applyPhysicalChange } from './physical-body-ops';
import { readAttachedMaterials, readBodyMaterials } from './body-materials';
import { bodyKeys, type BodyOperation } from './body-access';
import { hasBearingMaterial, readPortIndex, readPortKey } from '../../domain/module-body';
import { readConnectionKey, spanStock } from '../../domain/module-connection';
import { validateSpanSolid } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-state';
import { contactLoop } from './support-ground';
import { resolveSpanSupport } from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-support' }>['params'];
type Input = Readonly<{ state: BodyState; site: StructureSite }>;

function hasAddress(ref?: Params['seat']) {
	return (
		typeof ref?.module === 'string' &&
		Boolean(ref.module) &&
		typeof ref.socket === 'string' &&
		Boolean(ref.socket)
	);
}

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-support', message });

function applySupport({ state, site }: Input, params: Params, owner?: string) {
	if (params?.version !== 'body-model/1' || !hasAddress(params.seat) || !hasAddress(params.bearing))
		return invalid('Expected versioned support port addresses');
	const id = `support/${readConnectionKey([params.seat, params.bearing])}`;
	const author = owner ?? id;
	if (state.bodies.some(({ id, physical }) => id === params.seat.module && physical?.free))
		return applyPhysicalChange(() => addPhysicalBearing(state, params, 'compression', author));
	return applyOccupiedSupport({ state, site }, params, id, author);
}

function applyOccupiedSupport({ state, site }: Input, params: Params, id: string, owner: string) {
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
		[...materials, ...readAttachedMaterials(state)],
		params.bearing
	);
	if (typeof result === 'string') return invalid(result);
	return {
		ok: true as const,
		value: { ...state, supports: [...(state.supports ?? []), { ...result, owner }] }
	};
}

export const bodySupportOp = {
	id: 'body-support' as const,
	bodyAccess: (params) => {
		const seat = (params as Partial<Params> | undefined)?.seat;
		return { reads: 'all', writes: bodyKeys(seat?.module) };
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

export function validateAuthoredSupports({ bodies, supports }: BodyState) {
	for (const { seat, bearing, contacts, ground } of supports ?? []) {
		const seatBody = bodies.find(({ id }) => id === seat.owner);
		const host = bodies.find(({ id }) => id === bearing.owner);
		const tolerance = spanStock.toleranceM;
		if (!seatBody || !hasBearingMaterial(seatBody, seat, contactLoop(contacts[0]), tolerance))
			throw new RangeError('Support seat has no surviving solid material');
		if (
			!ground &&
			(!host || !hasBearingMaterial(host, bearing, contactLoop(contacts[1]), tolerance))
		)
			throw new RangeError('Support bearing has no surviving solid material');
	}
}
