import { pierceStudyDefaults as defaults } from '../../../config/module-study';
import { bounds, type Bounds3, type Vec3 } from '../../../lib/core/geometry';
import { Random } from '../../../lib/core/random';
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
} from '../../../lib/domain/module-body';
import { hasSpanOverlap } from '../../../lib/domain/module-connection';
import {
	readShellStudy,
	shellStudyBody,
	type ShellCore,
	type ShellStudyExtension,
	type ShellStudyParams
} from './shell-study';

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
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const shellCoreOf: Readonly<Record<PierceCore, ShellCore>> = {
	flat: 'slab',
	group: 'block',
	tower: 'tower'
};
const unitFill: Vec3 = [1, 1, 1];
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
	z === 0 && Math.abs(x) + Math.abs(y) === 1 && x * y === 0 ? [x, y, 0] : undefined;

/** Side faces of the captured cores, one per bay and storey, in ID order. */
function readFaces(bodies: readonly ModuleBody[], cores: readonly string[]): Face[] {
	return bodies
		.filter(({ id }) => cores.includes(id))
		.flatMap(({ id: body, patches }) =>
			patches.flatMap(({ id: patch, normal, inset }) => {
				const axis = axisOf(normal);
				const extent = bounds(inset);
				if (!axis || !extent) return [];
				const tangent: Vec3 = [-axis[1], axis[0], 0];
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
						centre: [0, 1, 2].map((i) => (extent.min[i] + extent.max[i]) * half) as unknown as Vec3,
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
	return [0, 1, 2, 3, 4, 5, 6, 7].map((bits) =>
		at(
			face,
			bits & 1 ? lengthM - depthM : -depthM,
			(bits & 2 ? half : -half) * widthM,
			(bits & 4 ? half : -half) * heightM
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
	return Math.hypot(...[0, 1, 2].map((i) => Math.max(0, a.min[i] - b.max[i], b.min[i] - a.max[i])));
}

/** Whether two parallel faces of the boxes sit neither flush nor clearly offset (acceptance L5). */
function crowds(a: Bounds3, b: Bounds3) {
	const [flush, readable] = defaults.pierceStudyReadableM;
	return [0, 1, 2].some((axis) => {
		const others = [0, 1, 2].filter((i) => i !== axis);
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
	const [flush, readable] = defaults.pierceStudyReadableM;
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
	share: number;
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
	const lateral = [half, -half].map((side) => at(face, 0, side * draws.width, 0));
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
	const lateral = [half, -half].map((side) => at(face, 0, side * draws.width, 0));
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

function readDraws(stream: Random, face: Face, parked: readonly Vec3[]): Draws | undefined {
	const wide = Math.min(...parked.map(([, y]) => y));
	const high = Math.min(...parked.map(([, , z]) => z));
	const draw = (field: string) => stream.derive(`${field} ${face.id}`).number();
	const [wLow, wHigh] = defaults.pierceStudyWidthM;
	const [hLow, hHigh] = defaults.pierceStudyHeightM;
	const [dLow, dHigh] = defaults.pierceStudyDepthM;
	const margin = 2 * defaults.pierceStudyFaceMarginM;
	const width = Math.min(wLow + draw('width') * (wHigh - wLow), face.width - margin, wide);
	const height = Math.min(hLow + draw('height') * (hHigh - hLow), face.height - margin, high);
	const depth = dLow + draw('depth') * (dHigh - dLow);
	const share = draw('protrusion');
	const reach = draw('inside reach');
	if (width < wLow || height < hLow) return undefined;
	return { width, height, depth, share, reach };
}

/** Whether rule, marked or off selection lets an eligible guest pierce. */
function selects(stream: Random, params: PierceStudyParams, face: Face, id: string) {
	const selection = params.selection ?? 'rule';
	if (selection === 'off') return false;
	if (selection === 'marked') return params.marked?.includes(id) ?? true;
	return stream.derive(`pierce ${face.id}`).number() < bodyPierceDefaults.fraction;
}

/** Visits candidate faces in drawn order. The pierce rule draws once per eligible face; a
 * selected guest that clears the cores, the other guests and the shell cuts its plate. The
 * remaining count is filled by guests that stay inside the shell, rule rejects first. */
function readGuests(
	seed: number,
	params: PierceStudyParams,
	faces: readonly Face[],
	shell: ShellGeometry,
	context: Context
) {
	const stream = Random.create({ seed }).derive(siteId);
	const [fewest, most] = defaults.pierceStudyGuestCount;
	const count = stream.derive('guest count').number({ min: fewest, max: most + 1, integer: true });
	const keys = new Map(faces.map((face) => [face.id, stream.derive(`order ${face.id}`).number()]));
	const order = faces.toSorted((a, b) => (keys.get(a.id) ?? 0) - (keys.get(b.id) ?? 0));
	const range = bodyPierceDefaults.protrusion;
	const longest = Math.min(...context.parked.map(([x]) => x), defaults.pierceStudyMaxLengthM);
	const guests: Omit<PierceGuest, 'id'>[] = [];
	const others: Face[] = [];
	let current = shell;
	for (const face of order) {
		if (guests.length >= count) break;
		const draws = readDraws(stream, face, context.parked);
		if (!draws) continue;
		const protrusion = params.protrusion ?? range.min + draws.share * (range.max - range.min);
		const narrow = { ...draws, width: defaults.pierceStudyWidthM[0] };
		const pierce =
			tryPierce(face, draws, current, context, protrusion, longest) ??
			(draws.width > narrow.width
				? tryPierce(face, narrow, current, context, protrusion, longest)
				: undefined);
		if (!pierce) continue;
		if (!selects(stream, params, face, parkId(guests.length))) others.push(face);
		else if (clearOf(pierce.box, face.body, guests, context)) {
			const { shell: cut, ...fit } = pierce;
			current = cut;
			guests.push({ face, pierces: true, depthM: draws.depth, ...fit });
		}
	}
	const used = new Set(guests.map(({ face }) => face.id));
	for (const face of [...others, ...order.filter((face) => !others.includes(face))]) {
		if (guests.length >= count) break;
		if (used.has(face.id)) continue;
		const draws = readDraws(stream, face, context.parked);
		const inside = draws && tryInside(face, draws, current, context);
		if (!draws || !inside || !clearOf(inside.box, face.body, guests, context)) continue;
		used.add(face.id);
		guests.push({ face, pierces: false, depthM: draws.depth, ...inside });
	}
	return guests.map((guest, index): PierceGuest => ({ ...guest, id: parkId(index) }));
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

/** Resolves a seeded core and its shell, then guests out of the core faces, of which a rule lets
 * some pierce the shell through framed openings while the others stay inside it (#232). */
export function readPierceStudy(seed: number, params: PierceStudyParams = {}) {
	const core =
		params.core ?? Random.create({ seed }).derive(siteId).derive('core').sample(pierceCores)[0];
	const shellParams: ShellStudyParams = {
		offsetM: params.offsetM,
		facets:
			params.facets ??
			Random.create({ seed }).derive(siteId).derive('facets').sample(defaults.pierceStudyFacets)[0],
		rimM: params.rimM,
		yawDeg: params.yawDeg,
		yawMax: params.yawMax,
		core: shellCoreOf[core],
		...(core === 'group' && { wingRange: defaults.pierceStudyWings })
	};
	const [, most] = defaults.pierceStudyGuestCount;
	const slots = Array.from({ length: most }, (_, index) => index);
	// The first pass parks every possible guest at unit fill to measure its cell body.
	const base = readShellStudy(seed, shellParams, {
		guests: slots.map((index) => ({ id: parkId(index), cells: parkCells(index), fill: unitFill })),
		inserts: []
	});
	const parked = slots.map((index): Vec3 => {
		const box = bounds(
			base.bodies.find(({ id }) => id === parkId(index))?.patches.flatMap(({ inset }) => inset) ??
				[]
		);
		if (!box) throw new RangeError(`Parking cell of ${parkId(index)} has no body`);
		return [0, 1, 2].map((i) => box.max[i] - box.min[i]) as unknown as Vec3;
	});
	const frame = buildBodyFrame(base.frame, worldBodyFrame);
	const coreIds = base.shell.core;
	const coreBodies = base.bodies.filter(({ id }) => coreIds.includes(id));
	const shell = buildShell(
		base.shell,
		coreBodies.map(({ patches }) => patches.flatMap(({ inset }) => inset)),
		frame,
		0
	);
	const coreBoxes = coreBodies.flatMap(({ id, patches }) => {
		const box = bounds(patches.flatMap(({ inset }) => inset));
		return box ? [{ id, box }] : [];
	});
	const context = { frame, coreBoxes, parked };
	const guests = readGuests(seed, params, readFaces(base.bodies, coreIds), shell, context);
	const study = readShellStudy(seed, shellParams, readExtension(guests, parked));
	return { ...study, core, guests, selection: params.selection ?? 'rule' };
}
