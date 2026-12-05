import { readBodyMaterials } from './body-materials';
import { bodyKeys, type BodyOperation } from './body-access';
import { readPortIndex, readPortKey } from '../../domain/module-body';
import { readConnectionKey, spanStock, type PortPair } from '../../domain/module-connection';
import { validateSpanSolid, buildBodySpan } from '../architecture-connections';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode, ResolvedBodySpan } from './body-model';
import { readSpanLandings } from './span-landings';
import type { BodyState } from './body-placement';
import type { SelectedStudySpan } from './study-recipe';
import { readShellSolids } from './shell-state';
import {
	createSpanSeat,
	readCantileverRatio,
	resolveSpanSupport,
	type ResolvedSpanSupport
} from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-span' }>['params'];
type Launch = Readonly<{ state: BodyState; site: StructureSite; span?: SelectedStudySpan }>;

export function readSpanAttachments(state: BodyState) {
	return [
		...(state.spans?.flatMap(({ material, supports }) => [
			...material,
			...supports.map((support) => support.material)
		]) ?? []),
		...(state.supports?.map(({ material }) => material) ?? []),
		...readShellSolids(state.shells),
		...(state.shells?.flatMap(({ legs }) => legs.map(({ material }) => material)) ?? [])
	];
}

function readSpanPorts({ state, site }: Launch, ends: Params['ends']): PortPair | undefined {
	const ports = readPortIndex(state.bodies);
	const rejected = new Set(
		state.cutPorts?.flatMap(({ source, status }) =>
			status === 'rejected' ? [readPortKey(source)] : []
		)
	);
	const [start, end] = ends.map((ref) => {
		const key = readPortKey(ref);
		const port = ports.get(key);
		if (port && !rejected.has(key) && site.occupancy.get(port.role.cell) === port.owner)
			return port;
	});
	if (start && end) return [start, end];
}

function readRun({ state, site }: Launch, params: Params, pair: PortPair) {
	const materials = readBodyMaterials(state);
	const complex = materials.find((solid) => !validateSpanSolid(solid));
	if (complex) return `No convex clearance pieces for ${complex.body}`;
	const occupied = [...materials, ...readSpanAttachments(state)];
	const span = buildBodySpan(pair, params, occupied);
	if (typeof span === 'string') return span;
	if (state.spans?.some(({ link }) => link.id === span.id))
		return { ok: false as const, code: 'invalid-parameters', message: 'Duplicate span' };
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
		landings = readSpanLandings(state, span.id, pair, span.contacts, span.along);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return error.message;
	}
	return {
		...landings,
		link: { id: span.id, ends: params.ends, role: params.mode, contactsM: span.contacts },
		axis: [span.along[0], span.along[1]] as const,
		material: span.material,
		supports
	} satisfies Omit<ResolvedBodySpan, 'owner'> & ReturnType<typeof readSpanLandings>;
}

function applySpan(
	input: Launch,
	parameters: Partial<Params> & Pick<Params, 'version'>,
	owner?: string
) {
	if (input.span?.mode === 'off' && parameters?.version === 'body-model/1')
		return { ok: true as const, value: input.state };
	const params = { ...input.span, ...parameters } as Partial<Params>;
	if (
		params?.version !== 'body-model/1' ||
		!Array.isArray(params.ends) ||
		params.ends.length !== 2 ||
		params.ends.some((end) => !end?.module || !end.socket)
	)
		return {
			ok: false as const,
			code: 'invalid-parameters',
			message: 'Expected versioned span and two port addresses'
		};
	const pair = readSpanPorts(input, params.ends);
	if (!pair)
		return {
			ok: false as const,
			code: 'cut-port-rejected',
			message: 'Span has a missing or rejected port'
		};
	const run = readRun(input, params as Params, pair);
	if (typeof run !== 'string' && run.ok === false) return run;
	const state =
		typeof run === 'string'
			? {
					...input.state,
					spanRejections: [
						...(input.state.spanRejections ?? []),
						{
							id: `span/${readConnectionKey(params.ends)}`,
							mode: (params as Params).mode,
							reason: run
						}
					]
				}
			: {
					...input.state,
					sinkMaterials: run.materials,
					openings: [...(input.state.openings ?? []), ...run.openings],
					spans: [
						...(input.state.spans ?? []),
						{
							owner: owner ?? run.link.id,
							link: run.link,
							axis: run.axis,
							material: run.material,
							supports: run.supports
						}
					]
				};
	return { ok: true as const, value: state };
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
	version: '4',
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
