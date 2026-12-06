import { bodyAlignment } from '../../domain/module-body';
import { pierceStudyDefaults as defaults } from '../../../config/module-study';
import { bounds, type Bounds3, type Vec3 } from '../../core/geometry';
import type { NodeExecutionContext } from '../../core/dataflow';
import {
	bodyPierceDefaults,
	buildBodyFrame,
	buildShell,
	buildPiercedShell,
	readShellExit,
	readShellParts,
	worldBodyFrame,
	type BodyInsertParameters,
	type ModuleBody,
	type ShellGeometry
} from '../../domain/module-body';
import { hasSpanOverlap } from '../../domain/module-connection';
import {
	readShellLayout,
	shellAddress,
	shellConfig,
	shellStudyBody,
	type ShellCore,
	type ShellStudyExtension,
	type ShellStudyParams
} from './shell-study';
import { readShellChoices } from './shell-choices';
import { addressSpaceOp } from '../architecture-graph';
import { createOccupiedSite } from '../architecture-graph';
import { bodyStateOp } from '../architecture-graph';
import { studyPlacementOp } from './study-layout';
import { seededStudyOp, studyDraw } from './study-recipe';

export const pierceCores = ['flat', 'group', 'tower'] as const;
export type PierceCore = (typeof pierceCores)[number];
/** Rule draws per eligible guest; marked lets the listed (default: all) eligible guests pierce. */
export const pierceSelections = ['rule', 'marked', 'off'] as const;
export type PierceSelection = (typeof pierceSelections)[number];

/** Inspector edits and test switches. Unset fields are drawn from the seed. */
export type PierceStudyParams = Pick<
	ShellStudyParams,
	'offsetM' | 'facets' | 'rimM' | 'yawDeg' | 'yawMax'
> &
	Readonly<{
		core?: PierceCore;
		selection?: PierceSelection;
		/** Protrusion as a share of the guest length, for every piercing guest. */
		protrusion?: number;
		/** Guests that pierce in marked selection; every eligible guest when unset. */
		marked?: readonly string[];
	}>;

const siteId = 'pierce-site';
const drawVersion = '1';
const datum = /* Exact arithmetic: grade and zero displacement. */ 0;
const one = /* Exact arithmetic: normalized endpoint and full fill. */ 1;
const axes = /* Exact arithmetic: coordinate indices. */ [0, 1, 2] as const;
const boxCorners = /* Exact arithmetic: three-bit corner indices. */ [0, 1, 2, 3, 4, 5, 6, 7];
const [alongBit, acrossBit, heightBit] = /* Exact arithmetic: axis bit masks. */ [1, 2, 4];
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const shellCoreOf: Readonly<Record<PierceCore, ShellCore>> = {
	flat: 'slab',
	group: 'block',
	tower: 'tower'
};
const unitFill: Vec3 = [one, one, one];
/** Two cells in a row along X, so a guest can span a wide gap between core and shell. */
function parkCells(index: number) {
	const [rows, level] = [defaults.pierceStudyParkRows, defaults.pierceStudyParkLevel];
	const row = rows[index % rows.length];
	const x = 2 * Math.floor(index / rows.length);
	return [[x, row, level] as const, [x + 1, row, level] as const];
}
const parkId = (index: number) => `guest-${index}`;

type Face = Readonly<{
	id: string;
	body: string;
	patch: string;
	centre: Vec3;
	normal: Vec3;
	tangent: Vec3;
	width: number;
	height: number;
}>;

/** A guest the study poses: its anchor face, box in world metres and whether it pierces. */
export type PierceGuest = Readonly<{
	id: string;
	face: Face;
	pierces: boolean;
	plate?: string;
	depthM: number;
	lengthM: number;
	widthM: number;
	heightM: number;
	box: Bounds3;
}>;

/** The plan axis of an exactly axis-aligned side face; box lattice cores have no other. */
const axisOf = ([x, y, z]: Vec3): Vec3 | undefined =>
	z === datum && Math.abs(x) + Math.abs(y) === one && x * y === datum ? [x, y, datum] : undefined;

/** Side faces of the captured cores, one per bay and storey, in ID order. */
function readFaces(bodies: readonly ModuleBody[], cores: readonly string[]): Face[] {
	return bodies
		.filter(({ id }) => cores.includes(id))
		.flatMap(({ id: body, patches }) =>
			patches.flatMap(({ id: patch, normal, inset }) => {
				const axis = axisOf(normal);
				const extent = bounds(inset);
				if (!axis || !extent) return [];
				const tangent: Vec3 = [-axis[1], axis[0], datum];
				const span = (vector: Vec3) =>
					Math.abs(
						vector[0] * (extent.max[0] - extent.min[0]) +
							vector[1] * (extent.max[1] - extent.min[1])
					);
				return [
					{
						id: JSON.stringify([body, patch]),
						body,
						patch,
						centre: axes.map((i) => (extent.min[i] + extent.max[i]) * half) as unknown as Vec3,
						normal: axis,
						tangent,
						width: span(tangent),
						height: extent.max[2] - extent.min[2]
					}
				];
			})
		)
		.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const at = (face: Face, along: number, across: number, z: number): Vec3 => [
	face.centre[0] + face.normal[0] * along + face.tangent[0] * across,
	face.centre[1] + face.normal[1] * along + face.tangent[1] * across,
	face.centre[2] + z
];

function corners(face: Face, depthM: number, lengthM: number, widthM: number, heightM: number) {
	return boxCorners.map((bits) =>
		at(
			face,
			bits & alongBit ? lengthM - depthM : -depthM,
			(bits & acrossBit ? half : -half) * widthM,
			(bits & heightBit ? half : -half) * heightM
		)
	);
}

function boxFaces({ min, max }: Bounds3): Vec3[][] {
	const p = (x: number, y: number, z: number): Vec3 => [x, y, z];
	const [a, b] = [min, max];
	return [
		[p(a[0], a[1], a[2]), p(a[0], b[1], a[2]), p(b[0], b[1], a[2]), p(b[0], a[1], a[2])],
		[p(a[0], a[1], b[2]), p(b[0], a[1], b[2]), p(b[0], b[1], b[2]), p(a[0], b[1], b[2])],
		[p(a[0], a[1], a[2]), p(b[0], a[1], a[2]), p(b[0], a[1], b[2]), p(a[0], a[1], b[2])],
		[p(a[0], b[1], a[2]), p(a[0], b[1], b[2]), p(b[0], b[1], b[2]), p(b[0], b[1], a[2])],
		[p(a[0], a[1], a[2]), p(a[0], a[1], b[2]), p(a[0], b[1], b[2]), p(a[0], b[1], a[2])],
		[p(b[0], a[1], a[2]), p(b[0], b[1], a[2]), p(b[0], b[1], b[2]), p(b[0], a[1], b[2])]
	];
}

const grow = ({ min, max }: Bounds3, by: number): Bounds3 => ({
	min: min.map((value) => value - by) as unknown as Vec3,
	max: max.map((value) => value + by) as unknown as Vec3
});

function boxGap(a: Bounds3, b: Bounds3) {
	return Math.hypot(...axes.map((i) => Math.max(0, a.min[i] - b.max[i], b.min[i] - a.max[i])));
}

/** Whether two parallel faces of the boxes sit neither flush nor clearly offset (acceptance L5). */
function crowds(a: Bounds3, b: Bounds3) {
	const { positionToleranceM: flush, readableOffsetM: readable } = bodyAlignment;
	return axes.some((axis) => {
		const others = axes.filter((i) => i !== axis);
		const apart = Math.hypot(
			...others.map((i) => Math.max(0, a.min[i] - b.max[i], b.min[i] - a.max[i]))
		);
		if (apart >= readable) return false;
		return [a.min[axis], a.max[axis]].some((p) =>
			[b.min[axis], b.max[axis]].some((q) => {
				const offset = Math.abs(p - q);
				return offset > flush && offset < readable;
			})
		);
	});
}

/** Plate bottom, rim and coping top of the shell: horizontal faces a guest must not crowd. */
function crowdsShell(box: Bounds3, shell: ShellGeometry) {
	const { positionToleranceM: flush, readableOffsetM: readable } = bodyAlignment;
	const levels = readShellParts(shell)
		.flat()
		.filter((face) => face.every((point) => Math.abs(point[2] - face[0][2]) < flush))
		.map((face) => face[0][2]);
	return [box.min[2], box.max[2]].some((z) =>
		levels.some((level) => Math.abs(z - level) > flush && Math.abs(z - level) < readable)
	);
}

type Context = Readonly<{
	frame: ReturnType<typeof buildBodyFrame>;
	coreBoxes: readonly Readonly<{ id: string; box: Bounds3 }>[];
	/** Extents of each parked guest cell body at unit fill: length, width, height. */
	parked: readonly Vec3[];
}>;

function clearOf(
	box: Bounds3,
	anchor: string,
	accepted: readonly Readonly<{ box: Bounds3 }>[],
	context: Context
) {
	return (
		context.coreBoxes.every(
			({ id, box: core }) =>
				!crowds(box, core) && (id === anchor || boxGap(box, core) >= defaults.pierceStudyGuestGapM)
		) &&
		accepted.every(
			(guest) => !crowds(box, guest.box) && boxGap(box, guest.box) >= defaults.pierceStudyGuestGapM
		)
	);
}

function touchesShell(box: Bounds3, shell: ShellGeometry) {
	const faces = boxFaces(box);
	return readShellParts(shell).some((part) => hasSpanOverlap(faces, part));
}

type Draws = Readonly<{
	width: number;
	height: number;
	depth: number;
	reach: number;
}>;

/** A guest that cuts its exit plate, or undefined when the plate rules reject it. */
function tryPierce(
	face: Face,
	draws: Draws,
	shell: ShellGeometry,
	context: Context,
	protrusion: number,
	most: number
) {
	const lateral = [half, -half].map((side) => at(face, datum, side * draws.width, datum));
	const exit = readShellExit(shell, context.frame, lateral, face.normal);
	if (!exit) return undefined;
	// Protrusion is a share of the guest length: out = share × (reach + out).
	const reach = draws.depth + exit.outerM;
	const out = Math.max(bodyPierceDefaults.minProtrusionM, (protrusion / (1 - protrusion)) * reach);
	const lengthM = reach + out;
	if (lengthM > most) return undefined;
	const box = bounds(corners(face, draws.depth, lengthM, draws.width, draws.height));
	if (!box) return undefined;
	try {
		const cut = buildPiercedShell(
			shell,
			context.frame,
			exit.face,
			{
				cornersM: corners(face, draws.depth, lengthM, draws.width, draws.height),
				axis: face.normal
			},
			{ cut: face.id, clearanceM: bodyPierceDefaults.clearanceM }
		);
		return touchesShell(box, cut.shell) || crowdsShell(box, shell)
			? undefined
			: {
					plate: exit.face,
					lengthM,
					widthM: draws.width,
					heightM: draws.height,
					box,
					shell: cut.shell
				};
	} catch (error) {
		if (error instanceof RangeError) return undefined;
		throw error;
	}
}

/** A guest that stays inside the shell, keeping the inside gap to every plate. */
function tryInside(face: Face, draws: Draws, shell: ShellGeometry, context: Context) {
	const lateral = [half, -half].map((side) => at(face, datum, side * draws.width, datum));
	const exit = readShellExit(shell, context.frame, lateral, face.normal);
	const [least, most] = defaults.pierceStudyInsideReachM;
	const room = (exit?.innerM ?? 0) - defaults.pierceStudyInsideGapM;
	if (room < least) return undefined;
	const reach = least + draws.reach * (Math.min(most, room) - least);
	const lengthM = draws.depth + reach;
	const box = bounds(corners(face, draws.depth, lengthM, draws.width, draws.height));
	if (
		!box ||
		touchesShell(grow(box, defaults.pierceStudyInsideGapM), shell) ||
		crowdsShell(box, shell)
	)
		return undefined;
	return { lengthM, widthM: draws.width, heightM: draws.height, box };
}

function readDraws(
	context: NodeExecutionContext,
	face: Face,
	parked: readonly Vec3[]
): Draws | undefined {
	const wide = Math.min(...parked.map(([, y]) => y));
	const high = Math.min(...parked.map(([, , z]) => z));
	const draw = (field: string) => studyDraw(context, drawVersion, field, face.id).number();
	const [wLow, wHigh] = defaults.pierceStudyWidthM;
	const [hLow, hHigh] = defaults.pierceStudyHeightM;
	const [dLow, dHigh] = defaults.pierceStudyDepthM;
	const margin = 2 * defaults.pierceStudyFaceMarginM;
	const width = Math.min(wLow + draw('width') * (wHigh - wLow), face.width - margin, wide);
	const height = Math.min(hLow + draw('height') * (hHigh - hLow), face.height - margin, high);
	const depth = dLow + draw('depth') * (dHigh - dLow);
	const reach = draw('inside reach');
	if (width < wLow || height < hLow) return undefined;
	return { width, height, depth, reach };
}

function fitExit(
	face: Face,
	draws: Draws,
	shell: ShellGeometry,
	context: Context,
	protrusion: number,
	longest: number
) {
	const narrow = { ...draws, width: defaults.pierceStudyWidthM[0] };
	return (
		tryPierce(face, draws, shell, context, protrusion, longest) ??
		(draws.width > narrow.width
			? tryPierce(face, narrow, shell, context, protrusion, longest)
			: undefined)
	);
}

function widestExit<T extends { fit: { widthM: number } }>(candidates: readonly T[]) {
	return candidates.toSorted((a, b) => b.fit.widthM - a.fit.widthM)[0];
}

/** Assign eligible guests in face-ID order before applying selection or the guest cap. */
function readGuests(
	random: NodeExecutionContext,
	params: PierceStudyParams,
	faces: readonly Face[],
	shell: ShellGeometry,
	context: Context,
	coarserShells: () => Iterable<readonly [number, ShellGeometry]>
) {
	const draw = (field: string, subject = siteId) => studyDraw(random, drawVersion, field, subject);
	const [fewest, most] = defaults.pierceStudyGuestCount;
	const count = draw('guest count').number({ min: fewest, max: most + 1, integer: true });
	const range = bodyPierceDefaults.protrusion;
	const longest = Math.min(...context.parked.map(([x]) => x), defaults.pierceStudyMaxLengthM);
	const candidates = faces.flatMap((face) => {
		const draws = readDraws(random, face, context.parked);
		return draws ? [{ face, draws }] : [];
	});
	const piercingCandidates = candidates.map(({ face, draws }) => ({
		face,
		draws,
		protrusion:
			params.protrusion ?? draw('protrusion', face.id).number({ min: range.min, max: range.max })
	}));
	const eligible = piercingCandidates.flatMap((candidate) => {
		const { face, draws, protrusion } = candidate;
		const fit = fitExit(face, draws, shell, context, protrusion, longest);
		return fit && clearOf(fit.box, face.body, [], context) ? [{ ...candidate, fit }] : [];
	});
	const eligibleFaces = new Set(eligible.map(({ face }) => face.id));
	const selection = params.selection ?? 'rule';
	const selected = eligible.map((candidate, index) => {
		const id = parkId(index);
		const pierces =
			selection === 'marked'
				? (params.marked?.includes(id) ?? true)
				: selection === 'rule' &&
					draw('pierce selection', candidate.face.id).number() < bodyPierceDefaults.fraction;
		return { ...candidate, id, pierces };
	});
	const guests: PierceGuest[] = [];
	let fallbackFacets: number | undefined;
	let current = shell;
	for (const { id, face, draws, protrusion, pierces, fit: initialFit } of selected) {
		if (guests.length >= count) break;
		if (!pierces) continue;
		const pierce =
			current === shell ? initialFit : fitExit(face, draws, current, context, protrusion, longest);
		if (!pierce || !clearOf(pierce.box, face.body, guests, context)) continue;
		const { shell: cut, ...fit } = pierce;
		current = cut;
		guests.push({ id, face, pierces: true, depthM: draws.depth, ...fit });
	}
	if (selection === 'rule' && !guests.length) {
		let best = widestExit(eligible);
		for (const [facets, candidateShell] of best || params.facets !== undefined
			? []
			: coarserShells()) {
			const fits = piercingCandidates.flatMap((candidate) => {
				const { face, draws, protrusion } = candidate;
				const fit = fitExit(face, draws, candidateShell, context, protrusion, longest);
				return fit && clearOf(fit.box, face.body, [], context) ? [{ ...candidate, fit }] : [];
			});
			best = widestExit(fits);
			if (best) {
				fallbackFacets = facets;
				break;
			}
		}
		if (!best) throw new RangeError('Rule could not fit a pierce within the selected shell');
		const { shell: cut, ...fit } = best.fit;
		current = cut;
		const index = eligible.indexOf(best);
		const id =
			index < 0 ? parkId(candidates.findIndex(({ face }) => face === best.face)) : parkId(index);
		guests.push({ id, face: best.face, pierces: true, depthM: best.draws.depth, ...fit });
	}
	const used = new Set(guests.map(({ face }) => face.id));
	const insideCandidates = [
		...selected,
		...candidates
			.filter(({ face }) => !eligibleFaces.has(face.id))
			.map((candidate, index) => ({ ...candidate, id: parkId(eligible.length + index) }))
	];
	for (const { id, face, draws } of insideCandidates) {
		if (guests.length >= count) break;
		if (used.has(face.id) || guests.some((guest) => guest.id === id)) continue;
		const inside = tryInside(face, draws, current, context);
		if (!inside || !clearOf(inside.box, face.body, guests, context)) continue;
		guests.push({ id, face, pierces: false, depthM: draws.depth, ...inside });
	}
	return { guests, fallbackFacets };
}

function readExtension(
	guests: readonly PierceGuest[],
	parked: readonly Vec3[]
): ShellStudyExtension {
	const clearanceM = bodyPierceDefaults.clearanceM;
	return {
		guests: guests.map(({ id, lengthM, widthM, heightM }, index) => {
			const [x, y, z] = parked[index];
			return { id, cells: parkCells(index), fill: [lengthM / x, widthM / y, heightM / z] };
		}),
		inserts: guests.map(({ id, face, pierces, plate, depthM }): BodyInsertParameters => {
			const anchor = { body: face.body, face: face.patch };
			return pierces && plate
				? {
						guest: id,
						hosts: [anchor, { body: shellStudyBody, face: plate }],
						depthM,
						clearanceM,
						mode: 'pierce'
					}
				: { guest: id, hosts: [anchor], depthM, clearanceM, mode: 'sink' };
		})
	};
}

function readPierceRecipe(params: PierceStudyParams, random: NodeExecutionContext) {
	const seed = random.runKey.seed;
	const draw = (field: string) => studyDraw(random, drawVersion, field, siteId);
	const core = params.core ?? draw('core').sample(pierceCores)[0];
	const shellParams: ShellStudyParams = {
		offsetM: params.offsetM,
		facets: params.facets ?? draw('facet count').sample(defaults.pierceStudyFacets)[0],
		rimM: params.rimM,
		yawDeg: params.yawDeg,
		yawMax: params.yawMax,
		core: shellCoreOf[core],
		...(core === 'group' && { wingRange: defaults.pierceStudyWings })
	};
	const choices = readShellChoices(random, shellParams);
	const [, most] = defaults.pierceStudyGuestCount;
	const slots = Array.from({ length: most }, (_, index) => index);
	// Measure possible parking bodies at unit fill. Only the final guest layout enters the graph.
	const base = readShellLayout(seed, choices, shellParams, {
		guests: slots.map((index) => ({ id: parkId(index), cells: parkCells(index), fill: unitFill })),
		inserts: []
	});
	const addressed = addressSpaceOp.run(base.plan, shellAddress);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const { structureSite } = createOccupiedSite({
		site: addressed.value,
		occupancy: base.occupancy
	});
	const initial = bodyStateOp.run(structureSite).value;
	const placement = studyPlacementOp.run({ state: initial, layout: base.layout });
	if (!placement.ok) throw new RangeError(placement.message);
	const { bodies } = placement.value;
	const parked = slots.map((index): Vec3 => {
		const box = bounds(
			bodies.find(({ id }) => id === parkId(index))?.patches.flatMap(({ inset }) => inset) ?? []
		);
		if (!box) throw new RangeError(`Parking cell of ${parkId(index)} has no body`);
		return [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
	});
	const frame = buildBodyFrame(base.frame, worldBodyFrame);
	const coreIds = base.shell.core;
	const coreBodies = bodies.filter(({ id }) => coreIds.includes(id));
	const corePoints = coreBodies.map(({ patches }) => patches.flatMap(({ inset }) => inset));
	const resolveShell = (facets: number) =>
		buildShell({ ...base.shell, facets }, corePoints, frame, datum);
	const shell = resolveShell(choices.facets);
	// Unlocked facets may fall back to wider stock plates without another draw.
	function* coarserShells() {
		for (const facets of defaults.pierceStudyFacets.toReversed())
			if (facets < choices.facets) yield [facets, resolveShell(facets)] as const;
	}
	const coreBoxes = coreBodies.flatMap(({ id, patches }) => {
		const box = bounds(patches.flatMap(({ inset }) => inset));
		return box ? [{ id, box }] : [];
	});
	const resolved = readGuests(
		random,
		params,
		readFaces(bodies, coreIds),
		shell,
		{ frame, coreBoxes, parked },
		coarserShells
	);
	const facets = resolved.fallbackFacets ?? choices.facets;
	const { guests } = resolved;
	const study = readShellLayout(
		seed,
		{ ...choices, facets },
		shellParams,
		readExtension(guests, parked)
	);
	return { ...study, core, guests, selection: params.selection ?? 'rule' };
}

export const pierceRecipe = seededStudyOp(
	'pierce-ensemble',
	'4',
	[{ ...defaults, ...bodyAlignment }, bodyPierceDefaults, shellConfig],
	readPierceRecipe
);
