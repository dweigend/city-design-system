import type { Op } from '../../core/dataflow';
import {
	buildBodyFrame,
	fitModuleBody,
	readSinkFaces,
	readSinkSolids,
	worldBodyFrame,
	type ModuleBody,
	type CutPortRecord,
	type SinkMaterial,
	type ResolvedBodyFrame
} from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import type {
	BodyModelGeometry,
	BodyModelNode,
	BodySinkEvidence,
	TaggedBodyFace
} from './body-model';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];
export type BodyState = Readonly<{
	bodies: readonly ModuleBody[];
	placed: readonly string[];
	frames?: ReadonlyMap<string, ResolvedBodyFrame>;
	placementFrames?: ReadonlyMap<string, string>;
	parcels?: ReadonlyMap<string, readonly string[]>;
	rights?: StructureSite['site']['rights'];
	sinkMaterials?: readonly SinkMaterial[];
	cutPorts?: readonly CutPortRecord[];
	sinks?: readonly BodySinkEvidence[];
}>;

const statePort = { name: 'state', kind: 'body-state' };
const structurePort = { name: 'site', kind: 'structure-site' };

export const bodyStateOp = {
	id: 'body-state' as const,
	version: '1',
	ports: { inputs: ['site'], outputs: ['state'] },
	portSpecs: { inputs: [structurePort], outputs: [statePort] },
	run: ({ bodies, site }) => ({
		ok: true,
		value: {
			bodies,
			placed: [],
			rights: site.rights.map((group) => [...group]),
			parcels: new Map(site.space.cells.map(({ id, parcels }) => [id, [...parcels]]))
		}
	})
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
		if (source.inserted || source.carved)
			return invalid(`Body ${body} must be placed before insertion`);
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

const guestSlot = 'guest';
const pocketSlot = 'pocket';

function readGeometry({
	bodies,
	placementFrames,
	sinkMaterials,
	cutPorts,
	sinks
}: BodyState): BodyModelGeometry {
	const guests = new Set(sinks?.map(({ guest }) => guest));
	const materials = new Map(sinkMaterials?.map((material) => [material.id, material]));
	const faces = bodies.flatMap(({ id: body, patches }): readonly TaggedBodyFace[] => {
		const material = materials.get(body);
		const slot = guests.has(body) ? guestSlot : bodySlot;
		if (material)
			return readSinkFaces(material, sinkMaterials ?? []).map(({ cut, ...face }) => ({
				...face,
				parent: body,
				slot: face.role === 'pocket' ? pocketSlot : slot,
				frame: material.frame.frame,
				opening: null,
				...(cut && { cut })
			}));
		return patches.map(({ id: face, inset }) => ({
			id: { body, face },
			source: { body, face },
			parent: body,
			slot,
			role: 'exterior',
			frame: placementFrames?.get(body) ?? worldBodyFrame.frame,
			opening: null,
			outerM: inset,
			holesM: []
		}));
	});
	return {
		slots: sinks ? [bodySlot, guestSlot, pocketSlot] : [bodySlot],
		faces,
		ports: bodies.flatMap(({ ports }) => ports),
		cutPorts: cutPorts ?? [],
		...(sinks && { sinks, sinkSolids: sinkMaterials?.flatMap(readSinkSolids) }),
		openings: [],
		datums: [],
		links: []
	};
}

type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function publish({ site, state }: PublishInput) {
	const { bodies } = state;
	const placedSite = { ...site, bodies, ...(state.cutPorts && { cutPorts: state.cutPorts }) };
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
		restore: (snapshot, { site, state: { bodies, cutPorts } }) => {
			const placedSite = { ...site, bodies, ...(cutPorts && { cutPorts }) };
			return {
				structureSite: placedSite,
				connectionSite: placedSite,
				bodies,
				geometry: snapshot as BodyModelGeometry
			};
		}
	}
} satisfies Op<PublishInput, ReturnType<typeof publish>, undefined>;
