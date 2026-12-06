import { isAddress, isPositiveNumber } from './parameter-validation';
import type { BodyOperation } from './body-access';
import {
	buildShell,
	worldBodyFrame,
	type BodyShellParameters,
	type SinkSolid
} from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelNode } from './body-model';
import type { BodyState } from './body-placement';
import { boundSolid, solidsOverlap } from './solid-clearance';
import { readShellMaterials, readShellPieceSolids, type ResolvedShell } from './shell-state';
import { createSpanSeat, resolveSpanSupport, type ResolvedSpanSupport } from './span-supports';

type Params = Extract<BodyModelNode, { op: 'body-shell' }>['params'];

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-shell', message });

function readCoreFailure(state: BodyState, { core, frame }: Params) {
	const missing = core.find((id) => !state.placed.includes(id));
	if (missing) return `Shell core ${missing} is not placed`;
	if (core.some((id) => state.placementFrames?.get(id) === frame))
		return 'Shell frame must differ from every core frame';
}

function readFailure(state: BodyState, params: Params) {
	const { body, frame } = params;
	const taken =
		state.bodies.some(({ id }) => id === body) ||
		state.shells?.some(({ geometry }) => geometry.body === body);
	if (taken) return `Duplicate shell body ${body}`;
	const attached = [state.sinkMaterials, state.spans, state.supports].some((list) => list?.length);
	if (attached) return 'Shell must capture its cores before any attachment';
	if (frame === worldBodyFrame.frame || !state.frames?.has(frame))
		return `Shell needs its own defined frame, not ${frame}`;
	return readCoreFailure(state, params);
}

function resolve(
	state: BodyState,
	site: StructureSite,
	params: Params,
	owner?: string
): ResolvedShell | string {
	const failure = readFailure(state, params);
	if (failure) return failure;
	const frame = state.frames?.get(params.frame);
	if (!frame) return `Unknown shell frame ${params.frame}`;
	const cores = params.core.map((id) =>
		(state.bodies.find((entry) => entry.id === id)?.patches ?? []).flatMap(({ inset }) => inset)
	);
	const geometry = buildShell(params, cores, frame, site.site.lattice.datumZ);
	const occupied: SinkSolid[] = [
		...state.bodies.map(({ id, patches }) => ({
			body: id,
			facesM: patches.map(({ inset }) => inset)
		})),
		...readShellMaterials(state.shells)
	];
	const shellPieces = readShellPieceSolids(geometry).map(({ facesM }) => boundSolid(facesM));
	const blocked = occupied.find(({ facesM }) => {
		const solid = boundSolid(facesM);
		return shellPieces.some((piece) => solidsOverlap(piece, solid));
	});
	if (blocked) return `Shell plates cross body ${blocked.body}`;
	const legs: ResolvedSpanSupport[] = [];
	for (const [i, point] of geometry.legsM.entries()) {
		const id = `${params.body}/leg/${i}`;
		const seat = createSpanSeat(params.body, `leg/${i}`, params.body, point);
		const leg = resolveSpanSupport(id, seat, { ...site, bodies: state.bodies }, [
			...occupied,
			...legs.map(({ material }) => material)
		]);
		if (typeof leg === 'string') return leg;
		if (!leg.ground) return `Shell leg ${id} must stand on the ground`;
		legs.push(leg);
	}
	if (!legs.length) return 'Shell has no legs';
	return { owner: owner ?? params.body, geometry, core: [...params.core], legs };
}

type Input = Readonly<{ state: BodyState; site: StructureSite; shell?: BodyShellParameters }>;
type Overrides = Partial<Params> & Pick<Params, 'version'>;

function isShellParameters(params: Partial<Params>): params is Params {
	const { version, body, core, frame, offsetM, thicknessM, facets, rimM } = params;
	return (
		version === 'body-model/1' &&
		isAddress(body) &&
		isAddress(frame) &&
		Array.isArray(core) &&
		core.length > 0 &&
		Array.from(core).every(isAddress) &&
		isPositiveNumber(offsetM) &&
		isPositiveNumber(thicknessM) &&
		Number.isSafeInteger(facets) &&
		isPositiveNumber(rimM)
	);
}

function applyShell({ state, site, shell: defaults }: Input, params: Overrides, owner?: string) {
	const merged = { ...defaults, ...params, version: params?.version };
	if (!isShellParameters(merged))
		return invalid('Expected versioned shell, frame, cores and dimensions');
	try {
		const shell = resolve(state, site, merged, owner);
		if (typeof shell === 'string') return invalid(shell);
		return { ok: true as const, value: { ...state, shells: [...(state.shells ?? []), shell] } };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return invalid(error.message);
	}
}

/** Captures the selected placed cores before attachments and adds the shell body, its plates,
 * coping and grounded legs. Guests added later never change the outline. */
export const bodyShellOp = {
	id: 'body-shell' as const,
	bodyAccess: (params) => {
		const body = (params as Partial<Params> | undefined)?.body;
		return { reads: 'all', writes: typeof body === 'string' ? [body] : 'all' };
	},
	version: '6',
	ports: { inputs: ['state', 'site', 'shell'], outputs: ['state'] },
	portSpecs: {
		inputs: [
			{ name: 'state', kind: 'body-state' },
			{ name: 'site', kind: 'structure-site' },
			{ name: 'shell', kind: 'shell-parameters', optional: true }
		],
		outputs: [{ name: 'state', kind: 'body-state' }]
	},
	run: applyShell,
	runWithContext(input, params, { runKey }) {
		return applyShell(input, params, runKey.nodeId);
	}
} satisfies BodyOperation<Input, BodyState, Overrides>;
