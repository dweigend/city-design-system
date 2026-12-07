import { statePort, structurePort, type BodyState } from './body-state';
import { bodyKeys, type BodyOperation } from './body-access';
import { readFoundationLevels } from './foundations';
import { buildBodyFrame, fitModuleBody, worldBodyFrame } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode } from './body-model';
export { placedSiteOp } from './placed-site';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];
export const bodyStateOp = {
	id: 'body-state' as const,
	bodyAccess: () => ({ reads: 'all', writes: [] }),
	version: '2',
	ports: { inputs: ['site'], outputs: ['state'] },
	portSpecs: { inputs: [structurePort], outputs: [statePort] },
	run: (input) => ({
		ok: true,
		value: {
			bodies: input.bodies,
			placed: [],
			...(input.site.passport && { passport: input.site.passport }),
			foundationLevels: readFoundationLevels(input),
			rights: input.site.rights.map((group) => [...group]),
			parcels: new Map(input.site.space.cells.map(({ id, parcels }) => [id, [...parcels]]))
		}
	})
} satisfies BodyOperation<StructureSite, BodyState, undefined>;

function readFrame(state: BodyState, id: string) {
	return id === worldBodyFrame.frame ? worldBodyFrame : state.frames?.get(id);
}

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });

export const bodyFrameOp = {
	id: 'body-frame' as const,
	bodyAccess: () => ({ reads: [], writes: [] }),
	version: '1',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [statePort], outputs: [statePort] },
	run(state, params) {
		if (params?.version !== 'body-model/1')
			return invalid('Expected body frame parameters body-model/1');
		if (readFrame(state, params.frame)) return invalid(`Duplicate frame ${params.frame}`);
		const parent = readFrame(state, params.parent);
		if (!parent)
			return invalid(
				`Unresolved parent ${params.parent} for frame ${params.frame}; check frame order and cycles`
			);
		try {
			const frame = buildBodyFrame(params, parent);
			return {
				ok: true,
				value: { ...state, frames: new Map(state.frames).set(frame.frame, frame) }
			};
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	}
} satisfies BodyOperation<BodyState, BodyState, FrameParams>;

function readPlaceableBody(state: BodyState, body: string) {
	const source = state.bodies.find(({ id }) => id === body);
	if (!source) throw new RangeError(`Unknown occupied body ${body}`);
	if (
		source.physical?.free ||
		source.inserted ||
		source.carved ||
		state.sinkMaterials?.some(({ id }) => id === body)
	)
		throw new RangeError(`Body ${body} must be placed before insertion or landing cuts`);
	if (state.placed.includes(body)) throw new RangeError(`Duplicate placement of body ${body}`);
	return source;
}

function placeBody(
	state: BodyState,
	{ body, frame, profile, fill, setbackM, seating }: PlacementParams
): BodyState {
	const source = readPlaceableBody(state, body);
	const pose = readFrame(state, frame);
	if (!pose) throw new RangeError(`Unknown placement frame ${frame}`);
	const resolved = fitModuleBody(
		source,
		{ body, frame, profile, fill, setbackM, ...(seating !== undefined && { seating }) },
		pose,
		state.foundationLevels?.get(body)
	);
	return {
		...state,
		bodies: state.bodies.map((entry) => (entry === source ? resolved : entry)),
		placed: [...state.placed, body],
		...(frame !== worldBodyFrame.frame && {
			placementFrames: new Map(state.placementFrames).set(body, frame)
		})
	};
}

export const bodyPlacementOp = {
	id: 'body-placement' as const,
	bodyAccess: (params) => {
		const bodies = bodyKeys((params as Partial<PlacementParams> | undefined)?.body);
		return { reads: bodies, writes: bodies };
	},
	version: '3',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [statePort], outputs: [statePort] },
	run(state, params) {
		if (params?.version !== 'body-model/1')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected body placement parameters body-model/1'
			};
		try {
			return { ok: true, value: placeBody(state, params) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	}
} satisfies BodyOperation<BodyState, BodyState, PlacementParams>;
