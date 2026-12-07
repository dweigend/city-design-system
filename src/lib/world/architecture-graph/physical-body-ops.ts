import {
	worldBodyFrame,
	buildFreeBody,
	readModulePassport,
	buildRibbonBody,
	type FreeBodyParameters,
	type RibbonParameters
} from '../../domain/module-body';
import type { BodyOperation } from './body-access';
import type { BodyState } from './body-state';

export const physicalStatePort = { name: 'state', kind: 'body-state' };
export const physicalPorts = {
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [physicalStatePort], outputs: [physicalStatePort] }
};

export const physicalInvalid = (message: string) => ({
	ok: false as const,
	code: 'invalid-parameters',
	message
});
export const bodyModelVersion = 'body-model/1';
export type Versioned<P> = P & Readonly<{ version: typeof bodyModelVersion }>;
export const bodyFrameOf = (state: BodyState, id: string) =>
	id === worldBodyFrame.frame ? worldBodyFrame : state.frames?.get(id);

export function applyPhysicalChange(change: () => BodyState) {
	try {
		return { ok: true as const, value: change() };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return physicalInvalid(error.message);
	}
}

function definePhysicalBody<Id extends string, P extends { body: string; frame: string }>(
	id: Id,
	build: (state: BodyState, params: P, frame: typeof worldBodyFrame) => BodyState,
	version = '1'
): BodyOperation<BodyState, BodyState, Versioned<P>> & { readonly id: Id } {
	return {
		id,
		version,
		...physicalPorts,
		bodyAccess: (params) => {
			const body = (params as Partial<P> | undefined)?.body;
			return { reads: [], writes: typeof body === 'string' ? [body] : [] };
		},
		run(state, params) {
			if (params?.version !== bodyModelVersion) return physicalInvalid(`Expected ${id} parameters`);
			return applyPhysicalChange(() => {
				const frame = bodyFrameOf(state, params.frame);
				if (!frame) throw new RangeError(`Unknown frame ${params.frame}`);
				if (
					state.bodies.some(({ id }) => id === params.body) ||
					state.shells?.some(({ geometry }) => geometry.body === params.body)
				)
					throw new RangeError(`Duplicate body ${params.body}`);
				return {
					...build(state, params, frame),
					placementFrames: new Map(state.placementFrames).set(params.body, params.frame)
				};
			});
		}
	};
}

export const bodyFreeOp = definePhysicalBody<'body-free', FreeBodyParameters>(
	'body-free',
	(state, params, frame) => ({
		...state,
		bodies: [
			...state.bodies,
			buildFreeBody(
				{ ...params, passport: params.passport ?? readModulePassport(state, params.body) },
				frame
			)
		]
	})
);

export const bodyRibbonOp = definePhysicalBody<'body-ribbon', RibbonParameters>(
	'body-ribbon',
	(state, params, frame) => ({
		...state,
		bodies: [...state.bodies, buildRibbonBody(params, frame)]
	}),
	'2'
);
