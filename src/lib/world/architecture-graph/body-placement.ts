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
import { readSpanFooting, readSupportLink, type ResolvedSpanSupport } from './span-supports';
import { readShellSolids, type ResolvedShell } from './shell-state';
import type { Part } from '../../core/object';
import type { StructureSite } from '../architecture-structure';
import type {
	BodyModelGeometry,
	BodyModelNode,
	BodySinkEvidence,
	ResolvedBodySpan,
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
	spans?: readonly ResolvedBodySpan[];
	supports?: readonly ResolvedSpanSupport[];
	spanRejections?: BodyModelGeometry['spanRejections'];
	openings?: BodyModelGeometry['openings'];
	shells?: readonly ResolvedShell[];
}>;

/** Span columns, authored supports and shell legs in that order. */
function readAllSupports({ spans, supports, shells }: BodyState) {
	return [
		...(spans?.flatMap((span) => span.supports) ?? []),
		...(supports ?? []),
		...(shells?.flatMap(({ legs }) => legs) ?? [])
	];
}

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
const shellSlots = { plate: 'shell', coping: 'coping' } as const;

function readShellFaces(shells: readonly ResolvedShell[]): TaggedBodyFace[] {
	return shells.flatMap(({ geometry: { body, frame, pieces } }) =>
		pieces.flatMap(({ id: piece, kind, facesM }) =>
			facesM
				.filter(({ exposed }) => exposed)
				.map(({ face, outerM }) => {
					const id = { body, face: `${piece}/${face}` };
					return {
						id,
						source: id,
						parent: body,
						slot: shellSlots[kind],
						role: 'shell' as const,
						frame,
						opening: null,
						outerM,
						holesM: []
					};
				})
		)
	);
}
const pocketSlot = 'pocket';

function readGeometry(state: BodyState): BodyModelGeometry {
	const {
		bodies,
		placementFrames,
		sinkMaterials,
		cutPorts,
		sinks,
		spans,
		supports: authored,
		openings,
		spanRejections,
		shells
	} = state;
	const guests = new Set(sinks?.map(({ guest }) => guest));
	const entrances = new Set(openings?.map(({ id }) => id));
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
				opening: cut && entrances.has(cut) ? cut : null,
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
	const supports = readAllSupports(state);
	const spanSolids = spans?.flatMap(({ material }) => material) ?? [];
	const tagged = (solids: typeof spanSolids, role: 'span' | 'support'): TaggedBodyFace[] =>
		solids.flatMap(({ body, facesM }, piece) =>
			facesM.map((outerM, index) => {
				const id = { body, face: `${piece}/${index}` };
				return {
					id,
					source: id,
					parent: body,
					role,
					frame: worldBodyFrame.frame,
					slot: role,
					opening: null,
					outerM,
					holesM: []
				};
			})
		);
	return {
		slots: [
			bodySlot,
			...(sinks ? [guestSlot] : []),
			...(sinkMaterials?.length ? [pocketSlot] : []),
			...(spanSolids.length ? ['span'] : []),
			...(supports.length ? ['support'] : []),
			...(shells?.length ? Object.values(shellSlots) : [])
		],
		faces: [
			...faces,
			...readShellFaces(shells ?? []),
			...tagged(spanSolids, 'span'),
			...tagged(
				supports.map(({ material }) => material),
				'support'
			)
		],
		ports: [
			...bodies.flatMap(({ ports }) => ports),
			...supports.flatMap(({ seat, bearing, ground }) => [
				...(bodies.some(({ id }) => id === seat.owner) ? [] : [seat]),
				...(ground ? [bearing] : [])
			])
		],
		cutPorts: cutPorts ?? [],
		...(sinks && { sinks }),
		...(sinkMaterials && { sinkSolids: sinkMaterials.flatMap(readSinkSolids) }),
		...(spanRejections && { spanRejections }),
		...(shells?.length ? { shellSolids: readShellSolids(shells) } : {}),
		...(spans || authored || shells?.length
			? { spanSolids: [...spanSolids, ...supports.map(({ material }) => material)] }
			: {}),
		...(spans && {
			spanBearings: spans.map(({ link, axis, supports }) => ({
				id: link.id,
				axis,
				bearings: supports.map(({ id, patchM }) => ({ joint: `${id}/seat`, patchM }))
			}))
		}),
		openings: openings ?? [],
		datums: [],
		links: [...(spans?.map(({ link }) => link) ?? []), ...supports.map(readSupportLink)]
	};
}

type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function publishSite(site: StructureSite, state: BodyState) {
	const { bodies, supports: authored, cutPorts } = state;
	const supports = readAllSupports(state);
	return {
		...site,
		bodies,
		...(cutPorts && { cutPorts }),
		...(supports.length && {
			spanBearings: supports.map(({ id, seat, bearing, contacts, ground }) => ({
				id,
				contacts,
				...(authored?.some((support) => support.id === id) && { upper: seat.owner }),
				...(ground ? {} : { lower: bearing.owner })
			})),
			spanFootings: supports.filter(({ ground }) => ground).map(readSpanFooting) as readonly Part[]
		})
	};
}

function publish({ site, state }: PublishInput) {
	const placedSite = publishSite(site, state);
	return {
		structureSite: placedSite,
		connectionSite: placedSite,
		bodies: state.bodies,
		geometry: readGeometry(state)
	};
}

export const placedSiteOp = {
	id: 'placed-site' as const,
	version: '2',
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
		restore: (snapshot, { site, state }) => {
			const placedSite = publishSite(site, state);
			return {
				structureSite: placedSite,
				connectionSite: placedSite,
				bodies: state.bodies,
				geometry: snapshot as BodyModelGeometry
			};
		}
	}
} satisfies Op<PublishInput, ReturnType<typeof publish>, undefined>;
