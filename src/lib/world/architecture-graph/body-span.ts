import { isAddress } from './parameter-validation';
import { readAttachedMaterials, readBodyMaterials } from './body-materials';
import { bodyKeys, type BodyOperation } from './body-access';
import { readPortIndex, readPortKey } from '../../domain/module-body';
import {
	spanModes,
	spanReach,
	spanStock,
	type PortPair,
	type SpanParameters
} from '../../domain/module-connection';
import { validateSpanSolid, buildBodySpan, readSpanId } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode, ResolvedBodySpan } from './body-model';
import { readSpanLandings } from './span-landings';
import type { BodyState } from './body-placement';
import {
	createSpanSeat,
	readCantileverRatio,
	resolveSpanSupport,
	type ResolvedSpanSupport
} from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-span' }>['params'];
type Launch = Readonly<{
	state: BodyState;
	site: StructureSite;
	span?: SpanParameters;
}>;

function readSpanPorts({ state, site }: Launch, ends: Params['ends']): PortPair | undefined {
	const ports = readPortIndex(state.bodies);
	const unavailable = new Set([
		...(state.cutPorts?.flatMap(({ source, status }) =>
			status === 'rejected' ? [readPortKey(source)] : []
		) ?? []),
		...(state.spans?.flatMap(({ link }) => link.ends.map(readPortKey)) ?? [])
	]);
	const [start, end] = ends.map((ref) => {
		const key = readPortKey(ref);
		if (unavailable.has(key)) return;
		const port = ports.get(key);
		return port && site.occupancy.get(port.role.cell) === port.owner ? port : undefined;
	});
	if (start && end) return [start, end];
}

function readRun({ state, site }: Launch, params: Params, pair: PortPair, owner: string) {
	const materials = readBodyMaterials(state);
	const complex = materials.find((solid) => !validateSpanSolid(solid));
	if (complex) return `No convex clearance pieces for ${complex.body}`;
	const occupied = [...materials, ...readAttachedMaterials(state)];
	const span = buildBodySpan(pair, params, occupied);
	if (typeof span === 'string') return span;
	const supports: ResolvedSpanSupport[] = [];
	for (const [i, seat] of span.seats.entries()) {
		const id = `${span.id}/support/${i}`;
		const support = resolveSpanSupport(
			id,
			createSpanSeat(span.id, id, pair[0].role.cell, seat),
			{ ...site, bodies: state.bodies },
			[...occupied, ...span.material, ...supports.map(({ material }) => material)]
		);
		if (typeof support === 'string') return support;
		supports.push(support);
	}
	const ratio = readCantileverRatio(
		span.along,
		span.material.flatMap(({ facesM }) => facesM.flat()),
		supports
	);
	if (!Number.isFinite(ratio) || ratio > spanStock.supportMaxRatio)
		return 'Span exceeds cantilever ratio';
	let landings;
	try {
		landings = readSpanLandings(state, span.id, owner, pair, span.contacts, span.along);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return error.message;
	}
	return {
		...landings,
		link: {
			id: span.id,
			ends: params.ends,
			role: params.mode,
			contactsM: span.contacts,
			endPorts: pair
		},
		axis: [span.along[0], span.along[1]] as const,
		material: span.material,
		supports
	} satisfies Omit<ResolvedBodySpan, 'owner'> & ReturnType<typeof readSpanLandings>;
}

function isSpanEnd(end: Params['ends'][number] | undefined) {
	return isAddress(end?.module) && isAddress(end?.socket);
}

function isSpanReach(value: unknown) {
	return (
		value === undefined ||
		(typeof value === 'number' && value >= spanReach.min && value <= spanReach.max)
	);
}

function isSpanParameters(params: Partial<Params>): params is Params {
	const { version, mode, ends, maxSpanM } = params;
	return (
		version === 'body-model/1' &&
		mode !== undefined &&
		spanModes.includes(mode) &&
		Array.isArray(ends) &&
		ends.length === /* Exact arithmetic: a span has two ends. */ 2 &&
		isSpanEnd(ends[0]) &&
		isSpanEnd(ends[1]) &&
		isSpanReach(maxSpanM)
	);
}

function hasSpanId(state: BodyState, id: string) {
	return (
		state.spans?.some(({ link }) => link.id === id) ||
		state.spanRejections?.some((rejection) => rejection.id === id)
	);
}

function applySpan(
	input: Launch,
	parameters: Partial<Params> & Pick<Params, 'version'>,
	owner?: string
) {
	const params = { ...input.span, ...parameters, version: parameters?.version };
	if (!isSpanParameters(params))
		return {
			ok: false as const,
			code: 'invalid-parameters',
			message: 'Expected a versioned deck, tube or stair with two port addresses and a valid reach'
		};
	const id = readSpanId(params.ends);
	if (hasSpanId(input.state, id))
		return { ok: false as const, code: 'invalid-parameters', message: 'Duplicate span' };
	const pair = readSpanPorts(input, params.ends);
	if (!pair)
		return {
			ok: false as const,
			code: 'cut-port-rejected',
			message: 'Span has a missing or rejected port'
		};
	const author = owner ?? id;
	const run = readRun(input, params, pair, author);
	return {
		ok: true as const,
		value:
			typeof run === 'string'
				? {
						...input.state,
						spanRejections: [
							...(input.state.spanRejections ?? []),
							{ id, mode: params.mode, reason: run }
						]
					}
				: addSpan(input.state, run, author)
	};
}

function addSpan(
	state: BodyState,
	run: Exclude<ReturnType<typeof readRun>, string>,
	owner: string
): BodyState {
	const { bodies, cutPorts, materials, openings, ...span } = run;
	return {
		...state,
		bodies,
		cutPorts: [...(state.cutPorts ?? []), ...cutPorts],
		sinkMaterials: materials,
		openings: [...(state.openings ?? []), ...openings],
		spans: [...(state.spans ?? []), { owner, ...span }]
	};
}

export const bodySpanOp = {
	id: 'body-span' as const,
	bodyAccess: (params) => {
		const ends = (params as Partial<Params> | undefined)?.ends;
		return {
			reads: 'all',
			writes: Array.isArray(ends) ? bodyKeys(...ends.map((end) => end?.module)) : 'all'
		};
	},
	version: '6',
	ports: { inputs: ['state', 'site', 'span'], outputs: ['state'] },
	portSpecs: {
		inputs: [
			{ name: 'state', kind: 'body-state' },
			{ name: 'site', kind: 'structure-site' },
			{ name: 'span', kind: 'span-parameters', optional: true }
		],
		outputs: [{ name: 'state', kind: 'body-state' }]
	},
	run: applySpan,
	runWithContext(input, params, { runKey }) {
		return applySpan(input, params, runKey.nodeId);
	}
} satisfies BodyOperation<Launch, BodyState, Partial<Params> & Pick<Params, 'version'>>;
