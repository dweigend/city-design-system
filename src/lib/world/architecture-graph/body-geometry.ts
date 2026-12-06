import { readSinkSolids, type SinkSolid } from '../../domain/module-body';
import type { ArchitectureSlot } from './slots';
import type { BodyModelGeometry } from './body-model';
import type { BodyState } from './body-state';
import { readSupportLink, type ResolvedSpanSupport } from './span-supports';
import { readBodyMaterials } from './body-materials';
import { readShellSolids } from './shell-state';
import {
	bodySlot,
	guestSlot,
	pocketSlot,
	readShellFaces,
	readTaggedFaces,
	tagAttachment,
	tagLoft
} from './body-faces';

/** Span columns, authored supports and shell legs in that order. */
export function readAllSupports({ spans, supports, shells }: BodyState) {
	return [
		...(spans?.flatMap((span) => span.supports) ?? []),
		...(supports ?? []),
		...(shells?.flatMap(({ legs }) => legs) ?? [])
	];
}

function readPhysicalAttachments({ physicalBearings }: BodyState) {
	const solids = physicalBearings?.flatMap(({ material }) => material ?? []) ?? [];
	const links = (physicalBearings ?? []).map(({ id, seat, bearing, contacts }) => ({
		id,
		role: 'support' as const,
		ends: [seat, bearing] as const,
		contactsM: contacts
	}));
	const faces = solids.flatMap(({ body, facesM, faceKeys }) =>
		facesM.map((outerM, i) => tagAttachment(body, faceKeys[i], 'support', outerM))
	);
	return { solids, links, faces };
}

function readCutSolids({ bodies, sinkMaterials }: BodyState) {
	const cut = bodies.filter(({ physical }) => physical?.voids?.length);
	const cutSolids = readBodyMaterials({ bodies: cut });
	return sinkMaterials || cutSolids.length
		? { sinkSolids: [...(sinkMaterials?.flatMap(readSinkSolids) ?? []), ...cutSolids] }
		: {};
}

function readSpanSolids(
	state: BodyState,
	spanSolids: readonly SinkSolid[],
	supports: readonly ResolvedSpanSupport[],
	physical: readonly SinkSolid[]
) {
	return state.spans || state.supports || state.shells?.length || physical.length
		? { spanSolids: [...spanSolids, ...supports.map(({ material }) => material), ...physical] }
		: {};
}

function readGeometrySlots(
	{ sinks, pierces, sinkMaterials, shells }: BodyState,
	faces: ReturnType<typeof readTaggedFaces>,
	hasSpan: boolean,
	hasSupport: boolean
) {
	const slots: ArchitectureSlot[] = [bodySlot];
	if (sinks || pierces || faces.some(({ slot }) => slot === guestSlot)) slots.push(guestSlot);
	if (sinkMaterials?.length || faces.some(({ role }) => role === 'pocket')) slots.push(pocketSlot);
	if (hasSpan) slots.push('span');
	if (hasSupport) slots.push('support');
	return [...slots, ...readShellSlots(shells)];
}

function readShellSlots(shells: BodyState['shells']): readonly ArchitectureSlot[] {
	if (!shells?.length) return [];
	return shells.some(({ geometry }) => geometry.openings.length)
		? ['shell', 'coping', 'collar']
		: ['shell', 'coping'];
}

function readAttachmentFaces({ spans = [], supports = [], shells = [] }: BodyState) {
	return [
		...readShellFaces(shells),
		...spans.flatMap(({ owner, material, link }) =>
			material.flatMap((solid, piece) => tagLoft(solid, 'span', owner, `${link.role}/${piece}`))
		),
		...spans.flatMap(({ owner, supports }) =>
			supports.flatMap(({ id, material }) => tagLoft(material, 'support', owner, id))
		),
		...supports.flatMap(({ owner, material }) => tagLoft(material, 'support', owner, 'column')),
		...shells.flatMap(({ owner, legs }) =>
			legs.flatMap(({ id, material }) => tagLoft(material, 'support', owner, id))
		)
	];
}

function readCutEvidence(state: BodyState) {
	const { sinks, pierces, spanRejections } = state;
	return {
		...(sinks && { sinks }),
		...(pierces && { pierces }),
		...readCutSolids(state),
		...(spanRejections && { spanRejections })
	};
}

function readSpanBearings({ spans }: BodyState) {
	return {
		...(spans && {
			spanBearings: spans.map(({ link, axis, supports }) => ({
				id: link.id,
				axis,
				bearings: supports.map(({ id, patchM }) => ({ joint: `${id}/seat`, patchM }))
			}))
		})
	};
}

function readAttachmentEvidence(
	state: BodyState,
	spanSolids: readonly SinkSolid[],
	supports: readonly ResolvedSpanSupport[],
	physical: readonly SinkSolid[]
) {
	const { shells } = state;
	return {
		...(shells?.length ? { shellSolids: readShellSolids(shells) } : {}),
		...readSpanSolids(state, spanSolids, supports, physical),
		...readSpanBearings(state)
	};
}

function readGeometryPorts({ bodies }: BodyState, supports: readonly ResolvedSpanSupport[]) {
	return [
		...bodies.flatMap(({ ports }) => ports),
		...supports.flatMap(({ seat, bearing, ground, wall }) => [
			...(bodies.some(({ id }) => id === seat.owner) ? [] : [seat]),
			...(ground || wall ? [bearing] : [])
		])
	];
}

export function readGeometry(state: BodyState): BodyModelGeometry {
	const { cutPorts, openings, datums, spans, physicalBearings, polarFrames } = state;
	const supports = readAllSupports(state);
	const spanSolids = (spans ?? []).flatMap(({ material }) => material);
	const faces = readTaggedFaces(state);
	const physical = readPhysicalAttachments(state);
	return {
		slots: readGeometrySlots(
			state,
			faces,
			spanSolids.length > 0,
			supports.length > 0 || physical.solids.length > 0
		),
		faces: [...faces, ...physical.faces, ...readAttachmentFaces(state)],
		ports: readGeometryPorts(state, supports),
		cutPorts: cutPorts ?? [],
		...readCutEvidence(state),
		...readAttachmentEvidence(state, spanSolids, supports, physical.solids),
		openings: openings ?? [],
		datums: datums ?? [],
		links: [
			...(spans ?? []).map(({ link }) => link),
			...supports.map(readSupportLink),
			...physical.links
		],
		...(physicalBearings && { physicalBearings }),
		...(polarFrames && { polarFrames })
	};
}
