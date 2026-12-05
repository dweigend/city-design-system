import type { Op } from '../../core/dataflow';
import {
	resolveBodyFrame,
	fitModuleBody,
	worldBodyFrame,
	type ModuleBody,
	type ResolvedBodyFrame
} from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelGeometry, BodyModelNode } from './body-model';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];
type BodyState = Readonly<{
	bodies: readonly ModuleBody[];
	placed: readonly string[];
	frames?: ReadonlyMap<string, ResolvedBodyFrame>;
	placementFrames?: ReadonlyMap<string, string>;
}>;

const statePort = { name: 'state', kind: 'body-state' };
const structurePort = { name: 'site', kind: 'structure-site' };

export const bodyStateOp = {
	id: 'body-state' as const,
	version: '1',
	ports: { inputs: ['site'], outputs: ['state'] },
	portSpecs: { inputs: [structurePort], outputs: [statePort] },
	run: ({ bodies }) => ({ ok: true, value: { bodies, placed: [] } })
} satisfies Op<StructureSite, BodyState, undefined>;

function readFrame(state: BodyState, id: string) {
	return id === worldBodyFrame.frame ? worldBodyFrame : state.frames?.get(id);
}

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });

export const bodyFrameOp = {
	id: 'body-frame' as const,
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
			const frame = resolveBodyFrame(params, parent);
			return {
				ok: true,
				value: { ...state, frames: new Map(state.frames).set(frame.frame, frame) }
			};
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	}
} satisfies Op<BodyState, BodyState, FrameParams>;

export const bodyPlacementOp = {
	id: 'body-placement' as const,
	version: '1',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [statePort], outputs: [statePort] },
	run(state, params) {
		if (params?.version !== 'body-model/1')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected body placement parameters body-model/1'
			};
		const { body, frame, profile, fill, setbackM } = params;
		const source = state.bodies.find(({ id }) => id === body);
		if (!source)
			return { ok: false, code: 'invalid-parameters', message: `Unknown occupied body ${body}` };
		if (state.placed.includes(body))
			return {
				ok: false,
				code: 'invalid-parameters',
				message: `Duplicate placement of body ${body}`
			};
		try {
			const pose = readFrame(state, frame);
			if (!pose) return invalid(`Unknown placement frame ${frame}`);
			const resolved = fitModuleBody(source, { body, frame, profile, fill, setbackM }, pose);
			return {
				ok: true,
				value: {
					...state,
					bodies: state.bodies.map((entry) => (entry === source ? resolved : entry)),
					placed: [...state.placed, body],
					...(frame !== worldBodyFrame.frame && {
						placementFrames: new Map(state.placementFrames).set(body, frame)
					})
				}
			};
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return { ok: false, code: 'invalid-parameters', message: error.message };
		}
	}
} satisfies Op<BodyState, BodyState, PlacementParams>;

const bodySlot = 'module';

function readGeometry({ bodies, placementFrames }: BodyState): BodyModelGeometry {
	return {
		slots: [bodySlot],
		faces: bodies.flatMap(({ id: body, patches }) =>
			patches.map(({ id: face, inset }) => ({
				id: { body, face },
				source: { body, face },
				parent: body,
				slot: bodySlot,
				role: 'exterior',
				frame: placementFrames?.get(body) ?? worldBodyFrame.frame,
				opening: null,
				outerM: inset,
				holesM: []
			}))
		),
		ports: bodies.flatMap(({ ports }) => ports),
		cutPorts: [],
		openings: [],
		datums: [],
		links: []
	};
}

type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function publish({ site, state }: PublishInput) {
	const { bodies } = state;
	const placedSite = { ...site, bodies };
	return {
		structureSite: placedSite,
		connectionSite: placedSite,
		bodies,
		geometry: readGeometry(state)
	};
}

export const placedSiteOp = {
	id: 'placed-site' as const,
	version: '1',
	ports: {
		inputs: ['site', 'state'],
		outputs: ['structureSite', 'connectionSite', 'bodies', 'geometry']
	},
	portSpecs: {
		inputs: [structurePort, statePort],
		outputs: [
			{ name: 'structureSite', kind: 'structure-site' },
			{ name: 'connectionSite', kind: 'connection-site' },
			{ name: 'bodies', kind: 'module-bodies' },
			{ name: 'geometry', kind: 'body-geometry' }
		]
	},
	run: (input) => ({ ok: true, value: publish(input) }),
	checkpoint: {
		save: ({ geometry }) => geometry,
		restore: (snapshot, { site, state: { bodies } }) => {
			const placedSite = { ...site, bodies };
			return {
				structureSite: placedSite,
				connectionSite: placedSite,
				bodies,
				geometry: snapshot as BodyModelGeometry
			};
		}
	}
} satisfies Op<PublishInput, ReturnType<typeof publish>, undefined>;
