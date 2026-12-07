import type { Random } from '../../core/random';
import { applyCut } from './apply-cut';
import { applyMass } from './apply-mass';
import { applyPose } from './apply-pose';
import { applyShell } from './apply-shell';
import { applySpan } from './apply-span';
import { readFinalPoseBearings } from './pose-bearings';
import { readBodySite, type BodySite } from './body-site';
import {
	createBodyState,
	readBodyGeometryPhase,
	readPlacedBodies,
	type BodyState
} from './body-state';
import type {
	BodyId,
	HouseBuildContext,
	HouseDocument,
	PartReading,
	PartSpec,
	PartStatus,
	SkipReason,
	TypologyPart
} from './contract';
import { readPartSpec } from './parts';
import {
	isBodyPart,
	orderParts,
	readPipelinePart,
	type OrderedPart,
	type PipelinePart
} from './pipeline-order';
import {
	isResolvedTarget,
	readAllStatus,
	readAnyStatus,
	readBodyStatus,
	readTargetFailure,
	resolveAnyTargets,
	resolveBodyTarget,
	type ResolvedTarget
} from './targets';

type BodyPhase = Readonly<{ house: HouseDocument; site: BodySite; state: BodyState }>;
type ReadingPart = PartReading['part'];

function readPartFit(part: ReadingPart): SkipReason | undefined {
	if ('id' in part) return;
	try {
		readPartSpec(part);
	} catch (error) {
		if (error instanceof RangeError || error instanceof TypeError) return 'no-fit';
		throw error;
	}
}

function createReading(part: ReadingPart, status: PartStatus, body?: BodyId): PartReading {
	// The order assigns a body to every mass and to no other kind.
	return { ...status, part, ...(part.kind === 'mass' && { body }) } as PartReading;
}

function readMass({ source, key, body }: OrderedPart, phase: BodyPhase): PartReading {
	if (source.kind !== 'mass' || body === undefined) throw new TypeError('Expected a mass entry');
	const { state, house, site } = phase;
	const { on, through = [], role } = source.options;
	const addresses = on === undefined ? through : [on, ...through];
	const targets = addresses.map((address) => resolveBodyTarget(state.entries, address));
	const failure = readTargetFailure(targets);
	const part = readPipelinePart(source, { draw: failure === undefined });
	if (part.kind !== 'mass') throw new TypeError('Expected resolved mass options');
	const rejected = failure ?? readPartFit(part);
	const placed =
		rejected ??
		applyMass({
			body,
			options: part.options,
			house,
			site,
			entries: state.entries,
			targets: targets.filter(isResolvedTarget),
			user: key === body
		});
	const reason = typeof placed === 'string' ? placed : undefined;
	state.entries.set(body, typeof placed === 'string' ? { role } : { role, placed });
	return createReading(part, readAllStatus(targets, reason), body);
}

function readSpan(source: Extract<PipelinePart, { kind: 'span' }>, key: string, state: BodyState) {
	const from = resolveBodyTarget(state.entries, source.options.from);
	const to = resolveBodyTarget(state.entries, source.options.to);
	const targets = [from, to] as const;
	const failure = readTargetFailure(targets);
	const part = readPipelinePart(source, { draw: failure === undefined });
	if (part.kind !== 'span') throw new TypeError('Expected resolved span options');
	const fit = readPartFit(part);
	if (!isResolvedTarget(from) || !isResolvedTarget(to) || fit)
		return createReading(part, readAllStatus(targets, failure ?? fit));
	const result = applySpan([from, to], part.options, state.entries, key);
	if (typeof result === 'string') return createReading(part, readAllStatus(targets, result));
	state.spans.push(result.span);
	state.spanContacts.push(result.contact);
	return createReading(part, readAllStatus(targets));
}

function applyBodyCut(
	part: Extract<PartSpec, { kind: 'cut' }>,
	{ body, placed }: ResolvedTarget,
	key: string,
	state: BodyState
) {
	const result = applyCut(placed, part.options, key);
	if (typeof result === 'string') return result;
	state.entries.set(body, { role: placed.role, placed: { ...placed, module: result.body } });
	state.cutPorts.push(...result.cutPorts);
	state.openings.push(...result.openings);
	state.voidFaces.push(...result.voidFaces);
}

function applyToBody(part: ReadingPart, key: string, target: ResolvedTarget, phase: BodyPhase) {
	const { state, site } = phase;
	const { placed, body } = target;
	if (part.kind === 'cut') return applyBodyCut(part, target, key, state);
	if (part.kind === 'shell') {
		const shell = applyShell(placed, part.options, key);
		if (typeof shell === 'string') return shell;
		state.shells.push(shell);
		return;
	}
	if (part.kind === 'pose') {
		const result = applyPose(placed, part.options, site, state.entries, key);
		if (typeof result === 'string') return result;
		state.entries.set(body, { role: placed.role, placed: result.placed });
		if (result.bearing) state.physicalBearings.set(body, result.bearing);
	}
}

function readBodyPart(entry: OrderedPart, phase: BodyPhase): PartReading {
	const { source, key } = entry;
	if (source.kind === 'mass') return readMass(entry, phase);
	if (source.kind === 'span') return readSpan(source, key, phase.state);
	const targets = resolveAnyTargets(phase.state.entries, source.options.on);
	let firstEvaluated: ReadingPart | undefined;
	const bodies = targets.map((target) => {
		if (!isResolvedTarget(target)) return readBodyStatus(target.body, target.reason);
		const part = readPipelinePart(source, { draw: true });
		firstEvaluated ??= part;
		return readBodyStatus(target.body, readPartFit(part) ?? applyToBody(part, key, target, phase));
	});
	return createReading(
		firstEvaluated ?? readPipelinePart(source, { draw: false }),
		readAnyStatus(bodies)
	);
}

/** Applies the ordered body parts to fresh build-local state and returns the statics inputs. */
export function runBodyPhase(
	document: HouseDocument,
	context: HouseBuildContext,
	typologyParts: readonly TypologyPart[],
	houseRandom: Random
) {
	// DrawnNumber closures already carry their derived typology stream.
	// The caller retains the house stream for the later phases.
	void houseRandom;
	const state = createBodyState();
	const site = readBodySite(document, context);
	const ordered = orderParts(document, typologyParts);
	const phase = { house: document, site, state };
	const parts = ordered
		.filter(({ source }) => isBodyPart(source.kind))
		.map((part) => readBodyPart(part, phase));
	return {
		geometry: readBodyGeometryPhase(state),
		parts,
		site,
		bodies: readPlacedBodies(state.entries),
		entries: state.entries,
		cutPorts: state.cutPorts,
		openings: state.openings,
		voidFaces: state.voidFaces,
		physicalBearings: readFinalPoseBearings(state),
		spanContacts: state.spanContacts,
		remainingParts: ordered.filter(({ source }) => !isBodyPart(source.kind))
	};
}
