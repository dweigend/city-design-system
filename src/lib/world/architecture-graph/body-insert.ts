import { bodyKeys, type BodyOperation } from './body-access';
import {
	bounds,
	displacement,
	dotProduct,
	readLoopAreaVector,
	scaled,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import {
	buildSinkInsertion,
	buildPiercedShell,
	readBodyFramePoint,
	readSinkSolids,
	hasSinkCrossing,
	worldBodyFrame,
	type BodyFaceRef,
	type ModuleBody,
	type SinkInsertion,
	type SinkMaterial
} from '../../domain/module-body';
import { hasSpanOverlap } from '../../domain/module-connection';
import type { BodyModelGeometry, BodyModelNode, BodyPierceEvidence } from './body-model';
import type { BodyState } from './body-placement';
import { readShellMaterials, type ResolvedShell } from './shell-state';

type Params = Extract<BodyModelNode, { op: 'body-insert' }>['params'];
const port = { name: 'state', kind: 'body-state' };
const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });
const midpoint = /* Exact arithmetic: midpoint weight. */ 0.5;
/** Bit masks of the three box axes; each of the eight corners picks min or max per axis. */
const axisBits = /* Exact arithmetic: one bit per axis. */ [1, 2, 4] as const;
const cornerCount = /* Exact arithmetic: corners of a box. */ 8;
const flip = /* Exact arithmetic: reverses a direction. */ -1;

/** A posed guest keeps clear of every shell plate, coping piece, collar and leg. */
function assertClearOfShells(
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

function assertRights(state: BodyState, participants: readonly ModuleBody[]) {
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
function anchor(state: BodyState, params: Params, hosts: readonly BodyFaceRef[], id: string) {
	const { guest, depthM, clearanceM, mode } = params;
	const source = readBox(state, guest);
	const targets = hosts.map((face) => {
		const body = readBox(state, face.body);
		return { body, face, frame: frameOf(state, body) };
	});
	assertRights(state, [source, ...targets.map(({ body }) => body)]);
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

function commit(
	state: BodyState,
	{ result, posed, replaced }: ReturnType<typeof anchor>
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

function resolveSink(state: BodyState, params: Params, id: string): BodyState {
	const anchored = anchor(state, params, params.hosts, id);
	assertClearOfShells(state.shells, anchored.posed, 'sink');
	const { result } = anchored;
	return {
		...commit(state, anchored),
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
	};
}

/** The eight world corners of the posed guest and its outward axis from the first entry face. */
function readGuestBox(posed: SinkMaterial, result: SinkInsertion) {
	const { min, max } = posed.box;
	const cornersM = Array.from({ length: cornerCount }, (_, bits) =>
		readBodyFramePoint(
			posed.frame,
			axisBits.map((bit, axis) => (bits & bit ? max[axis] : min[axis])) as unknown as Vec3
		)
	);
	const entry = result.entryFaces[0].outerM;
	const centre = (points: readonly Vec3[]) => {
		const extent = bounds(points);
		if (!extent) throw new RangeError('Insertion face has no extent');
		return scaled(extent.min.map((low, i) => low + extent.max[i]) as unknown as Vec3, midpoint);
	};
	const normal = unitVector(readLoopAreaVector(entry));
	const host = result.envelopes.flatMap(({ facesM }) => facesM.flat());
	const outward = dotProduct(normal, displacement(centre(host), centre(entry))) >= 0;
	return { cornersM, axis: outward ? normal : scaled(normal, flip) };
}

/** Pierce: the box hosts anchor the guest as in sink mode, then the guest cuts the full thickness
 * of each named shell plate and a collar frames each cut (FORM-15, FORM-16). */
function resolvePierce(state: BodyState, params: Params, id: string): BodyState {
	const shellIds = new Set(state.shells?.map(({ geometry }) => geometry.body));
	const boxes = params.hosts.filter(({ body }) => !shellIds.has(body));
	const plates = params.hosts.filter(({ body }) => shellIds.has(body));
	if (!boxes.length || shellIds.has(params.hosts[0].body))
		throw new RangeError('Pierce needs a box host first to anchor its guest');
	if (!plates.length) throw new RangeError('Pierce names no shell plate');
	if (new Set(plates.map(({ body }) => body)).size > 1)
		throw new RangeError('Pierce names plates of more than one shell');
	if (params.hosts.findIndex(({ body }) => shellIds.has(body)) < boxes.length)
		throw new RangeError('Pierce lists its anchor hosts before its shell plates');
	const anchored = anchor(state, params, boxes, id);
	const guest = readGuestBox(anchored.posed, anchored.result);
	let shells = [...(state.shells ?? [])];
	const openings: BodyModelGeometry['openings'][number][] = [];
	for (const face of plates) {
		const index = shells.findIndex(({ geometry }) => geometry.body === face.body);
		const { geometry } = shells[index];
		const frame = state.frames?.get(geometry.frame);
		if (!frame) throw new RangeError(`Unknown shell frame ${geometry.frame}`);
		const opening = encodeKey([id, face.body, face.face]);
		const cut = buildPiercedShell(geometry, frame, face.face, guest, {
			cut: opening,
			clearanceM: params.clearanceM
		});
		shells = shells.with(index, { ...shells[index], geometry: cut.shell });
		openings.push({
			id: opening,
			host: cut.opening.host,
			kind: 'pierce',
			rimM: cut.opening.rimM,
			bayAxisM: cut.opening.bayAxisM,
			group: id
		});
	}
	assertClearOfShells(shells, anchored.posed, 'pierce');
	const evidence: BodyPierceEvidence = {
		id,
		guest: params.guest,
		shell: plates[0].body,
		anchors: anchored.result.entryFaces,
		envelopes: anchored.result.envelopes,
		openings: openings.map((opening) => opening.id)
	};
	return {
		...commit(state, anchored),
		shells,
		openings: [...(state.openings ?? []), ...openings],
		pierces: [...(state.pierces ?? []), evidence]
	};
}

function resolve(state: BodyState, params: Params, id: string): BodyState {
	if (!Array.isArray(params.hosts) || !params.hosts[0])
		throw new RangeError('Insertion has no host faces');
	if (params.mode === 'sink') return resolveSink(state, params, id);
	if (params.mode === 'pierce') return resolvePierce(state, params, id);
	throw new RangeError(`Unknown insertion mode ${String(params.mode)}`);
}

export function buildBodyInsertion(state: BodyState, params: Params, nodeId: string) {
	if (params?.version !== 'body-model/1')
		return invalid('Expected body insertion parameters body-model/1');
	try {
		return { ok: true as const, value: resolve(state, params, nodeId) };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return invalid(error.message);
	}
}

export const bodyInsertOp = {
	id: 'body-insert' as const,
	bodyAccess: (params) => {
		const { guest, hosts } = (params as Partial<Params> | undefined) ?? {};
		return {
			reads: 'all',
			writes: bodyKeys(guest, ...(Array.isArray(hosts) ? hosts.map((host) => host?.body) : []))
		};
	},
	version: '1',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [port], outputs: [port] },
	run: () => invalid('Insertion requires its cutting node address'),
	runWithContext(state, params, { runKey }) {
		return buildBodyInsertion(state, params, runKey.nodeId);
	}
} satisfies BodyOperation<BodyState, BodyState, Params>;
