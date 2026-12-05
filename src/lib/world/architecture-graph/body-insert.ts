import type { Op } from '../../core/dataflow';
import {
	insert,
	readSinkSolids,
	sinkCrossesBody,
	worldBodyFrame,
	type ModuleBody,
	type SinkMaterial
} from '../../domain/module-body';
import { hasSpanOverlap } from '../../domain/module-connection';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-placement';
import { readShellMaterials } from './shell-state';

type Params = Extract<BodyModelNode, { op: 'body-insert' }>['params'];
const port = { name: 'state', kind: 'body-state' };
const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });

/** A posed guest keeps clear of every shell plate, coping piece and leg. */
function assertClearOfShells(state: BodyState, posed: SinkMaterial) {
	const shells = readShellMaterials(state.shells);
	const crossed = readSinkSolids(posed).flatMap(({ facesM }) =>
		shells.filter((solid) => hasSpanOverlap(facesM, solid.facesM))
	);
	if (crossed.length) throw new RangeError(`Sink crosses shell ${crossed[0].body}`);
}

function resolve(state: BodyState, params: Params, id: string): BodyState {
	const { guest, hosts, depthM, clearanceM, mode } = params;
	if (mode !== 'sink') throw new RangeError('Only sink insertion is supported');
	if (!Array.isArray(hosts) || !hosts[0]) throw new RangeError('Sink has no host faces');
	const byId = new Map(state.bodies.map((body) => [body.id, body]));
	const read = (id: string) => {
		const body = byId.get(id);
		if (!body) throw new RangeError(`Unknown occupied body ${id}`);
		return body;
	};
	const frame = ({ id }: ModuleBody) =>
		state.frames?.get(state.placementFrames?.get(id) ?? '') ?? worldBodyFrame;
	const source = read(guest);
	const targets = hosts.map((face) => {
		const body = read(face.body);
		return { body, face, frame: frame(body) };
	});
	const participants = [source, ...targets.map(({ body }) => body)];
	const parcels = new Set(
		participants.flatMap(({ cells }) => cells.flatMap((cell) => state.parcels?.get(cell) ?? []))
	);
	if (
		parcels.size > 1 &&
		!state.rights?.some((grant) => [...parcels].every((parcel) => grant.includes(parcel)))
	)
		throw new RangeError('Missing shared building rights across sink participants');

	const previous = state.sinkMaterials ?? [];
	const result = insert(source, targets, hosts[0], depthM, {
		clearanceM,
		mode,
		cut: id,
		guestFrame: frame(source),
		previous
	});
	const posed = result.materials.find((body) => body.id === guest);
	if (!posed) throw new RangeError('Sink has no posed guest');
	const replaced = new Map(result.bodies.map((body) => [body.id, body]));
	for (const body of state.bodies) {
		if (replaced.has(body.id)) continue;
		const peer = previous.find(({ id }) => body.id === id);
		if (
			sinkCrossesBody(posed, body, peer) ||
			result.materials.some((host) => host !== posed && sinkCrossesBody(host, body, peer, id))
		)
			throw new RangeError(`Sink crosses undeclared body ${body.id}`);
	}
	assertClearOfShells(state, posed);
	return {
		...state,
		bodies: state.bodies.map((body) => replaced.get(body.id) ?? body),
		placementFrames: new Map(state.placementFrames).set(guest, posed.frame.frame),
		sinkMaterials: [...previous.filter(({ id }) => !replaced.has(id)), ...result.materials],
		cutPorts: [...(state.cutPorts ?? []), ...result.cutPorts],
		sinks: [
			...(state.sinks ?? []),
			{ id, guest, depthM, entryFaces: result.entryFaces, envelopes: result.envelopes }
		]
	};
}

export const bodyInsertOp = {
	id: 'body-insert' as const,
	version: '1',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [port], outputs: [port] },
	run: () => invalid('Sink requires its cutting node address'),
	runWithContext(state, params, { runKey }) {
		if (params?.version !== 'body-model/1')
			return invalid('Expected body insertion parameters body-model/1');
		try {
			return { ok: true, value: resolve(state, params, runKey.nodeId) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	}
} satisfies Op<BodyState, BodyState, Params>;
