import { readPrismTargets, resolvePrismInsertion } from './body-prism-insert';
import {
	anchorBoxInsertion,
	assertClearOfShells,
	assertInsertionRights,
	commitBoxInsertion
} from './box-insertion';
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
	buildPiercedShell,
	readBodyFramePoint,
	type SinkInsertion,
	type SinkMaterial
} from '../../domain/module-body';
import type { BodyModelGeometry, BodyModelNode, BodyPierceEvidence } from './body-model';
import type { BodyState } from './body-state';

type Params = Extract<BodyModelNode, { op: 'body-insert' }>['params'];
const port = { name: 'state', kind: 'body-state' };
const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });
const midpoint = /* Exact arithmetic: midpoint weight. */ 0.5;
/** Bit masks of the three box axes; each of the eight corners picks min or max per axis. */
const axisBits = /* Exact arithmetic: one bit per axis. */ [1, 2, 4] as const;
const cornerCount = /* Exact arithmetic: corners of a box. */ 8;
const flip = /* Exact arithmetic: reverses a direction. */ -1;

function resolveSink(state: BodyState, params: Params, id: string): BodyState {
	const anchored = anchorBoxInsertion(state, params, params.hosts, id);
	assertClearOfShells(state.shells, anchored.posed, 'sink');
	const { result } = anchored;
	return {
		...commitBoxInsertion(state, anchored),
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

function partitionPierceHosts(state: BodyState, hosts: Params['hosts']) {
	const shellIds = new Set(state.shells?.map(({ geometry }) => geometry.body));
	const boxes = hosts.filter(({ body }) => !shellIds.has(body));
	const plates = hosts.filter(({ body }) => shellIds.has(body));
	if (!boxes.length || shellIds.has(hosts[0].body))
		throw new RangeError('Pierce needs a box host first to anchor its guest');
	if (!plates.length) throw new RangeError('Pierce names no shell plate');
	if (new Set(plates.map(({ body }) => body)).size > 1)
		throw new RangeError('Pierce names plates of more than one shell');
	if (hosts.findIndex(({ body }) => shellIds.has(body)) < boxes.length)
		throw new RangeError('Pierce lists its anchor hosts before its shell plates');
	return { boxes, plates };
}

/** Pierce: the box hosts anchor the guest as in sink mode, then the guest cuts the full thickness
 * of each named shell plate and a collar frames each cut (FORM-15, FORM-16). */
function resolvePierce(state: BodyState, params: Params, id: string): BodyState {
	const { boxes, plates } = partitionPierceHosts(state, params.hosts);
	const anchored = anchorBoxInsertion(state, params, boxes, id);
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
		...commitBoxInsertion(state, anchored),
		shells,
		openings: [...(state.openings ?? []), ...openings],
		pierces: [...(state.pierces ?? []), evidence]
	};
}

function resolve(state: BodyState, params: Params, id: string): BodyState {
	if (!Array.isArray(params.hosts) || !params.hosts[0])
		throw new RangeError('Insertion has no host faces');
	const prism = readPrismTargets(state, params);
	if (prism) {
		assertInsertionRights(state, [prism.source, ...prism.targets.map(({ body }) => body)]);
		return resolvePrismInsertion(state, params, id, prism);
	}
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
	version: '2',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [port], outputs: [port] },
	run: () => invalid('Insertion requires its cutting node address'),
	runWithContext(state, params, { runKey }) {
		return buildBodyInsertion(state, params, runKey.nodeId);
	}
} satisfies BodyOperation<BodyState, BodyState, Params>;
