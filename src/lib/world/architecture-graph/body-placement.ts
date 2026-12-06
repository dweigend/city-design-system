import type { ArchitectureSlot } from './slots';
import { readBodyMaterials } from './body-materials';
import { readPlacementConflict } from './placement-clearance';
import { bodyKeys, type BodyOperation } from './body-access';
import type { Op } from '../../core/dataflow';
import { readFoundationLevels } from './foundations';
import {
	buildBodyFrame,
	fitModuleBody,
	readSinkFaces,
	readSinkSolids,
	worldBodyFrame,
	type ModuleBody,
	type CutPortRecord,
	type SinkMaterial,
	type SinkSolid,
	type ResolvedBodyFrame
} from '../../domain/module-body';
import { readSpanFooting, readSupportLink, type ResolvedSpanSupport } from './span-supports';
import { readShellMaterials, readShellSolids, type ResolvedShell } from './shell-state';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { StructureSite } from '../architecture-structure';
import type {
	BodyModelGeometry,
	BodyModelNode,
	BodyPierceEvidence,
	BodySinkEvidence,
	ResolvedBodySpan,
	TaggedBodyFace
} from './body-model';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
type FrameParams = Extract<BodyModelNode, { op: 'body-frame' }>['params'];
export type BodyState = Readonly<{
	bodies: readonly ModuleBody[];
	placed: readonly string[];
	foundationLevels?: ReadonlyMap<string, number>;
	frames?: ReadonlyMap<string, ResolvedBodyFrame>;
	placementFrames?: ReadonlyMap<string, string>;
	parcels?: ReadonlyMap<string, readonly string[]>;
	rights?: StructureSite['site']['rights'];
	sinkMaterials?: readonly SinkMaterial[];
	cutPorts?: readonly CutPortRecord[];
	sinks?: readonly BodySinkEvidence[];
	pierces?: readonly BodyPierceEvidence[];
	spans?: readonly ResolvedBodySpan[];
	supports?: readonly (ResolvedSpanSupport & Readonly<{ owner: string }>)[];
	spanRejections?: BodyModelGeometry['spanRejections'];
	openings?: BodyModelGeometry['openings'];
	datums?: BodyModelGeometry['datums'];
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
	bodyAccess: () => ({ reads: 'all', writes: [] }),
	version: '2',
	ports: { inputs: ['site'], outputs: ['state'] },
	portSpecs: { inputs: [structurePort], outputs: [statePort] },
	run: (input) => ({
		ok: true,
		value: {
			bodies: input.bodies,
			placed: [],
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
		const { body, frame, profile, fill, setbackM, seating } = params;
		const source = state.bodies.find(({ id }) => id === body);
		if (!source)
			return { ok: false, code: 'invalid-parameters', message: `Unknown occupied body ${body}` };
		if (source.inserted || source.carved || state.sinkMaterials?.some(({ id }) => id === body))
			return invalid(`Body ${body} must be placed before insertion or landing cuts`);
		if (state.placed.includes(body))
			return {
				ok: false,
				code: 'invalid-parameters',
				message: `Duplicate placement of body ${body}`
			};
		try {
			const pose = readFrame(state, frame);
			if (!pose) return invalid(`Unknown placement frame ${frame}`);
			const foundationZ = state.foundationLevels?.get(body);
			const resolved = fitModuleBody(
				source,
				{ body, frame, profile, fill, setbackM, ...(seating !== undefined && { seating }) },
				pose,
				foundationZ
			);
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
} satisfies BodyOperation<BodyState, BodyState, PlacementParams>;

const bodySlot = 'module' satisfies ArchitectureSlot;

const guestSlot = 'guest' satisfies ArchitectureSlot;
const shellSlots = { plate: 'shell', coping: 'coping', collar: 'collar' } as const satisfies Record<
	ResolvedShell['geometry']['pieces'][number]['kind'],
	ArchitectureSlot
>;

/** Exposed shell faces. A cut plate face keeps its source and names its cuts; collar faces
 * carry the opening they frame. */
function readShellFaces(shells: readonly ResolvedShell[]): TaggedBodyFace[] {
	return shells.flatMap(({ geometry: { body, frame, pieces } }) =>
		pieces.flatMap(({ id: piece, kind, facesM, opening }) =>
			facesM
				.filter(({ exposed }) => exposed)
				.map(({ face, outerM, holesM, cuts }) => {
					const source = { body, face: `${piece}/${face}` };
					const id = cuts?.length ? { body, face: encodeKey([source.face, ...cuts]) } : source;
					return {
						id,
						source,
						parent: body,
						slot: shellSlots[kind],
						role: kind === 'collar' ? ('collar' as const) : ('shell' as const),
						frame,
						opening: opening ?? null,
						...(cuts?.length && { cut: cuts.at(-1) }),
						outerM,
						holesM: holesM ?? []
					};
				})
		)
	);
}
const pocketSlot = 'pocket' satisfies ArchitectureSlot;

function tagLoft(
	{ body, facesM }: NonNullable<BodyModelGeometry['spanSolids']>[number],
	role: 'span' | 'support',
	owner: string,
	piece: string
): TaggedBodyFace[] {
	// readSpanLoft emits the two end caps, followed by sides in boundary order.
	return facesM.map((outerM, index) => {
		const face =
			index === 0
				? 'from'
				: index === 1
					? 'to'
					: `side/${index - /* Exact arithmetic: the two cap faces. */ 2}`;
		const id = { body, face: encodeKey([owner, piece, face]) };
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
	});
}

function readGeometry(state: BodyState): BodyModelGeometry {
	const {
		bodies,
		placementFrames,
		sinkMaterials,
		cutPorts,
		sinks,
		pierces,
		spans,
		supports: authored,
		openings,
		spanRejections,
		shells
	} = state;
	const guests = new Set([...(sinks ?? []), ...(pierces ?? [])].map(({ guest }) => guest));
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
	const slots: ArchitectureSlot[] = [bodySlot];
	if (sinks || pierces) slots.push(guestSlot);
	if (sinkMaterials?.length) slots.push(pocketSlot);
	if (spanSolids.length) slots.push('span');
	if (supports.length) slots.push('support');
	if (shells?.length) slots.push('shell', 'coping');
	if (shells?.some(({ geometry }) => geometry.openings.length)) slots.push('collar');
	return {
		slots,
		faces: [
			...faces,
			...readShellFaces(shells ?? []),
			...(spans?.flatMap(({ owner, material, link }) =>
				material.flatMap((solid, piece) => tagLoft(solid, 'span', owner, `${link.role}/${piece}`))
			) ?? []),
			...(spans?.flatMap(({ owner, supports }) =>
				supports.flatMap(({ id, material }) => tagLoft(material, 'support', owner, id))
			) ?? []),
			...(authored?.flatMap(({ owner, material }) =>
				tagLoft(material, 'support', owner, 'column')
			) ?? []),
			...(shells?.flatMap(({ owner, legs }) =>
				legs.flatMap(({ id, material }) => tagLoft(material, 'support', owner, id))
			) ?? [])
		],
		ports: [
			...bodies.flatMap(({ ports }) => ports),
			...supports.flatMap(({ seat, bearing, ground, wall }) => [
				...(bodies.some(({ id }) => id === seat.owner) ? [] : [seat]),
				...(ground || wall ? [bearing] : [])
			])
		],
		cutPorts: cutPorts ?? [],
		...(sinks && { sinks }),
		...(pierces && { pierces }),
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
		datums: state.datums ?? [],
		links: [...(spans?.map(({ link }) => link) ?? []), ...supports.map(readSupportLink)]
	};
}

type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function readAttachments(state: BodyState): SinkSolid[] {
	return [
		...readShellMaterials(state.shells),
		...(state.spans?.flatMap(({ material, supports }) => [
			...material,
			...supports.map((support) => support.material)
		]) ?? []),
		...(state.supports?.map(({ material }) => material) ?? [])
	];
}

function publishSite(
	site: StructureSite,
	state: BodyState,
	attachments: readonly SinkSolid[] = readAttachments(state)
) {
	const { bodies, supports: authored, cutPorts, spans } = state;
	const supports = readAllSupports(state);
	const inserted = state.bodies.filter(({ inserted }) => inserted);
	const placementSolids = [
		...(inserted.length ? readBodyMaterials({ ...state, bodies: inserted }) : []),
		...attachments
	];
	return {
		...site,
		...(placementSolids.length && { placementSolids }),
		bodies,
		...(cutPorts && { cutPorts }),
		...(spans?.length && { occupiedPorts: spans.flatMap(({ link }) => link.ends) }),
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

function publish({ site, state }: PublishInput, attachments: readonly SinkSolid[]) {
	const placedSite = publishSite(site, state, attachments);
	return {
		structureSite: placedSite,
		connectionSite: placedSite,
		bodies: state.bodies,
		geometry: readGeometry(state)
	};
}

export const placedSiteOp = {
	id: 'placed-site' as const,
	version: '6',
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
	run(input) {
		try {
			const attachments = readAttachments(input.state);
			const conflict = readPlacementConflict(input.site, input.state, attachments);
			return conflict ? invalid(conflict) : { ok: true, value: publish(input, attachments) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	},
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
