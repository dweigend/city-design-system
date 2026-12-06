import {
	buildSinkInsertion,
	hasSinkCrossing,
	readSinkSolids,
	worldBodyFrame,
	type BodyFaceRef,
	type ModuleBody,
	type SinkMaterial
} from '../../domain/module-body';
import { hasSpanOverlap } from '../../domain/module-connection';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-state';
import { readShellMaterials, type ResolvedShell } from './shell-state';

type Params = Extract<BodyModelNode, { op: 'body-insert' }>['params'];

/** A posed guest keeps clear of every shell plate, coping piece, collar and leg. */
export function assertClearOfShells(
	shells: readonly ResolvedShell[] | undefined,
	posed: SinkMaterial,
	mode: Params['mode']
) {
	const materials = readShellMaterials(shells);
	const crossed = readSinkSolids(posed).flatMap(({ facesM }) =>
		materials.filter((solid) => hasSpanOverlap(facesM, solid.facesM))
	);
	if (crossed.length)
		throw new RangeError(
			`${mode === 'sink' ? 'Sink' : 'Pierce'} crosses shell ${crossed[0].body} outside its cut`
		);
}

function readBox(state: BodyState, id: string) {
	const body = state.bodies.find((entry) => entry.id === id);
	if (!body) throw new RangeError(`Unknown occupied body ${id}`);
	return body;
}

const frameOf = (state: BodyState, { id }: ModuleBody) =>
	state.frames?.get(state.placementFrames?.get(id) ?? '') ?? worldBodyFrame;

export function assertInsertionRights(state: BodyState, participants: readonly ModuleBody[]) {
	const parcels = new Set(
		participants.flatMap(({ cells }) => cells.flatMap((cell) => state.parcels?.get(cell) ?? []))
	);
	if (
		parcels.size > 1 &&
		!state.rights?.some((grant) => [...parcels].every((parcel) => grant.includes(parcel)))
	)
		throw new RangeError('Missing shared building rights across insertion participants');
}

/** Poses the guest against its box hosts and carves their pockets in one transaction. */
export function anchorBoxInsertion(
	state: BodyState,
	params: Params,
	hosts: readonly BodyFaceRef[],
	id: string
) {
	const { guest, depthM, clearanceM, mode } = params;
	const source = readBox(state, guest);
	const targets = hosts.map((face) => {
		const body = readBox(state, face.body);
		return { body, face, frame: frameOf(state, body) };
	});
	assertInsertionRights(state, [source, ...targets.map(({ body }) => body)]);
	const previous = state.sinkMaterials ?? [];
	const result = buildSinkInsertion(source, targets, hosts[0], depthM, {
		clearanceM,
		mode,
		cut: id,
		guestFrame: frameOf(state, source),
		previous
	});
	const posed = result.materials.find((body) => body.id === guest);
	if (!posed) throw new RangeError('Insertion has no posed guest');
	const replaced = new Map(result.bodies.map((body) => [body.id, body]));
	for (const body of state.bodies) {
		if (replaced.has(body.id)) continue;
		const peer = previous.find(({ id }) => body.id === id);
		if (
			hasSinkCrossing(posed, body, peer) ||
			result.materials.some((host) => host !== posed && hasSinkCrossing(host, body, peer, id))
		)
			throw new RangeError(`Insertion crosses undeclared body ${body.id}`);
	}
	return { result, posed, replaced };
}

export function commitBoxInsertion(
	state: BodyState,
	{ result, posed, replaced }: ReturnType<typeof anchorBoxInsertion>
): BodyState {
	const previous = state.sinkMaterials ?? [];
	return {
		...state,
		bodies: state.bodies.map((body) => replaced.get(body.id) ?? body),
		placementFrames: new Map(state.placementFrames).set(posed.id, posed.frame.frame),
		sinkMaterials: [...previous.filter(({ id }) => !replaced.has(id)), ...result.materials],
		cutPorts: [...(state.cutPorts ?? []), ...result.cutPorts]
	};
}
