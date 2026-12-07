import { applyCut } from './apply-cut';
import { applyMass, buildMassBody } from './apply-mass';
import { applyPose } from './apply-pose';
import { applyShell } from './apply-shell';
import { applySpan } from './apply-span';
import { readFinalBodyBearings, resolveFreeBodySupports } from './pose-bearings';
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
	TypologyPart
} from './contract';
import {
	isBodyPart,
	orderParts,
	readPipelinePart,
	readPartFit,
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
	const result = applySpan([from, to], part.options, state, key);
	if (typeof result === 'string') return createReading(part, readAllStatus(targets, result));
	state.spans.push(result.span);
	state.spanContacts.push(result.contact);
	return createReading(part, readAllStatus(targets));
}

function trimPrism(
	{ story, heightM }: Extract<PartSpec, { kind: 'cut' }>['options'],
	{ body, placed }: ResolvedTarget,
	state: BodyState
) {
	const { role, module, pose, dimensions, stories } = placed;
	if (
		placed.type !== 'prism' ||
		!module.physical ||
		module.physical.pieces[0] !== module.physical.envelope ||
		story === undefined ||
		story < 0 ||
		story >= stories
	)
		return 'no-fit';
	if (story === 0) {
		state.entries.set(body, { role });
		return;
	}
	if (heightM === undefined || heightM >= dimensions[2]) return 'no-fit';
	const trimmed = {
		...placed,
		stories: story,
		dimensions: [dimensions[0], dimensions[1], heightM] as const
	};
	const yaw = Math.atan2(pose.east[1], pose.east[0]);
	state.entries.set(body, {
		role,
		placed: { ...trimmed, module: buildMassBody(trimmed, 'ground', yaw) }
	});
}

function applyBodyCut(
	part: Extract<PartSpec, { kind: 'cut' }>,
	{ body, placed }: ResolvedTarget,
	key: string,
	state: BodyState
) {
	if (part.options.type === 'trim') return trimPrism(part.options, { body, placed }, state);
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
		state.shells.push({ ...shell, part });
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
	// Stored user options are values. A typology's lazy options belong to the part,
	// so resolve them once, when the first body actually reaches fitting.
	let firstEvaluated: ReadingPart | undefined;
	const bodies = targets.map((target) => {
		if (!isResolvedTarget(target)) return readBodyStatus(target.body, target.reason);
		const part = (firstEvaluated ??= readPipelinePart(source, { draw: true }));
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
	site = readBodySite(document, context)
) {
	const state = createBodyState();
	const ordered = orderParts(document, typologyParts);
	const phase = { house: document, site, state };
	const parts = ordered
		.filter(({ source }) => isBodyPart(source.kind))
		.map((part) => readBodyPart(part, phase));
	resolveFreeBodySupports(state, site.datumZ);
	return {
		geometry: readBodyGeometryPhase(state),
		shells: state.shells,
		parts,
		site,
		bodies: readPlacedBodies(state.entries),
		entries: state.entries,
		cutPorts: state.cutPorts,
		openings: state.openings,
		voidFaces: state.voidFaces,
		physicalBearings: readFinalBodyBearings(state),
		spanContacts: state.spanContacts,
		remainingParts: ordered.filter(({ source }) => !isBodyPart(source.kind))
	};
}
