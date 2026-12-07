import { prismBayAxis } from './prism-opening';
import {
	buildPrismInsertion,
	readExposedPrismGuest,
	isBoxInsertionBody,
	worldBodyFrame,
	type ModuleBody
} from '../../domain/module-body';
import { readAttachedMaterials, readBodyMaterials } from './body-materials';
import { readShellMaterials } from './shell-state';
import type { BodyModelGeometry, BodyModelNode } from './body-model';
import type { BodyState } from './body-state';
import { readSolidOverlap } from './solid-clearance';

type Params = Extract<BodyModelNode, { op: 'body-insert' }>['params'];

function findBody({ bodies }: BodyState, id: string) {
	const body = bodies.find((body) => body.id === id);
	if (!body) throw new RangeError(`Unknown insertion body ${id}`);
	return body;
}

export function readPrismTargets(state: BodyState, params: Params) {
	const { hosts, guest, prism } = params;
	if (hosts.some(({ body }) => state.shells?.some(({ geometry }) => geometry.body === body)))
		return;
	const source = findBody(state, guest);
	const targets = hosts.map((face) => ({
		body: findBody(state, face.body),
		face,
		exit: prism?.exits?.[face.body]
	}));
	const localBox = (body: ModuleBody) =>
		state.sinkMaterials?.some(({ id }) => id === body.id) ||
		isBoxInsertionBody(
			body,
			state.frames?.get(state.placementFrames?.get(body.id) ?? '') ?? worldBodyFrame
		);
	return prism || ![source, ...targets.map(({ body }) => body)].every(localBox)
		? { source, targets }
		: undefined;
}

function assertClear(state: BodyState, guest: ModuleBody) {
	const solids = readBodyMaterials({ bodies: [guest] });
	const blockers = [
		...readBodyMaterials({ ...state, bodies: state.bodies.filter(({ id }) => id !== guest.id) }),
		...readAttachedMaterials(state)
	];
	for (const { facesM } of solids) {
		const blocker = blockers.find((piece) => readSolidOverlap(facesM, piece.facesM));
		if (blocker)
			throw new RangeError(`Prism insertion crosses ${blocker.body} outside the resolved cut`);
	}
}

export function resolvePrismInsertion(
	state: BodyState,
	params: Params,
	id: string,
	{ source, targets }: NonNullable<ReturnType<typeof readPrismTargets>>
): BodyState {
	if (
		[source, ...targets.map(({ body }) => body)].some((body) =>
			state.sinkMaterials?.some(({ id }) => id === body.id)
		)
	)
		throw new RangeError('Prism insertion cannot reopen a box-cut body');
	const result = buildPrismInsertion(source, targets, params, id);
	const replacements = new Map(
		[result.guest, ...result.cuts.map(({ body }) => body)].map((body) => [body.id, body])
	);
	const openings = result.cuts.flatMap(({ body, openings }) =>
		openings.map(({ id: opening, face, rimM }): BodyModelGeometry['openings'][number] => ({
			id: opening,
			host: { body: body.id, face },
			kind: params.mode === 'pierce' ? 'pierce' : 'recess',
			rimM,
			bayAxisM: prismBayAxis(rimM),
			group: id
		}))
	);
	const next = {
		...state,
		bodies: state.bodies.map((body) => replacements.get(body.id) ?? body),
		openings: [...(state.openings ?? []), ...openings],
		cutPorts: [
			...(state.cutPorts ?? []),
			...result.cuts.flatMap(({ cutPorts }) => cutPorts),
			...result.cutPorts
		],
		...(params.mode === 'sink' && {
			prismSinks: new Map(state.prismSinks).set(params.guest, id),
			sinks: [
				...(state.sinks ?? []),
				{
					id,
					guest: params.guest,
					depthM: params.depthM,
					entryFaces: result.entryFaces,
					envelopes: result.envelopes
				}
			]
		})
	};
	assertClear(next, result.guest);
	return next;
}

function readSurroundingSolids(state: BodyState, guestId: string) {
	return [
		...readBodyMaterials(state).filter(({ body }) => body !== guestId),
		...readShellMaterials(state.shells),
		...(state.spans?.flatMap(({ link, material, supports }) => [
			...(link.ends.some(({ module }) => module === guestId) ? [] : material),
			...supports
				.filter(({ seat, bearing }) => seat.owner !== guestId && bearing.owner !== guestId)
				.map(({ material: supportMaterial }) => supportMaterial)
		]) ?? []),
		...(state.supports
			?.filter(({ seat, bearing }) => seat.owner !== guestId && bearing.owner !== guestId)
			.map(({ material }) => material) ?? []),
		...(state.physicalBearings
			?.filter(({ seat, bearing }) => seat.module !== guestId && bearing.module !== guestId)
			.flatMap(({ material }) => material ?? []) ?? [])
	];
}

/** Checks prism sink apertures against the solids that survive the full placement chain. */
export function finalizePrismSinkPorts(state: BodyState): BodyState {
	if (!state.prismSinks?.size) return state;
	const cutPorts = [...(state.cutPorts ?? [])];
	const bodies = state.bodies.map((guest) => {
		const operation = state.prismSinks?.get(guest.id);
		if (operation === undefined) return guest;
		const surrounding = readSurroundingSolids(state, guest.id).map(({ facesM }) => facesM);
		const exposed = readExposedPrismGuest(guest, surrounding, operation);
		cutPorts.push(...exposed.cutPorts);
		return exposed.body;
	});
	return { ...state, bodies, cutPorts };
}
