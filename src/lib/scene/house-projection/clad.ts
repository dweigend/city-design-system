import type { Vec2, Vec3 } from '../../core/geometry';
import { move, PlaceableObject } from '../../core/object';
import type { HouseFace } from '../../domain/house-court';
import { defaults } from '../../../config/house-projection';
import { shapeArrays } from '../surface';
import { readSurfaceLevel, type DisplayLevel } from '../focus';
import {
	createClad,
	fitModuleScale,
	lowerLevel,
	hasPrintedMarks,
	readFamily,
	readLevelDetail,
	type CladObject,
	type Cladding,
	type Patch,
	type SurfaceLevel,
	type SurfaceLevelAlias
} from '../../domain/material';
import {
	paintClad,
	readModelSurface,
	resolveSurfaces,
	type Drawable,
	type ModelMaterial,
	type ModelTone,
	type Surface,
	type SurfaceAssignment
} from '../surface';
import { houseLevels } from './levels';
import { planHouseMaterials, type HouseMaterials } from './materials';
import { houseUseColors, paintHousePhase, type ProgramDrawing } from './use-surfaces';

const { cladOffsetM, cladSkinM, plainCreaseRad } = defaults;

/** Where a house stands on the stage: a translation after a rotation in radians about Z, as
 * `move` applies it. */
export type HousePlacement = Readonly<{ translation: Vec3; radians: number }>;

/** Options of a clad house drawing: its cladding triangle budget, a placement, a seed for the
 * material draw and the surface level asked for, `plain` by default and at most the display
 * level's own (aliases: `relief` is near, `flat` is plain); `readHouseSalience` grants more. `light` is accepted and unused: model surfaces cast no shade
 * onto themselves (MAT-2). */
export type CladHouseOptions = Readonly<{
	budget: number;
	light?: Vec3;
	placement?: HousePlacement;
	seed?: number;
	level?: SurfaceLevel | SurfaceLevelAlias;
	/** Optional palette tint for the matte bodies at the plain level. Defaults to white board. */
	plainTone?: ModelTone;
	program?: ProgramDrawing;
	/** Keeps each part and its cladding independently addressable. */
	addressed?: boolean;
}>;

/** Plan area of a face in square meters, its outline (or rectangle) less its openings. */
// Exact arithmetic: the shoelace sum.
export function faceAreaM2({ size, outline, openings }: HouseFace): number {
	const ring: readonly Vec2[] =
		outline ?? /* Exact arithmetic: rectangle from the local origin to its stated size. */ [
			[0, 0],
			[size[0], 0],
			[size[0], size[1]],
			[0, size[1]]
		];
	const twice = ring.reduce((sum, [u0, v0], i) => {
		const [u1, v1] = ring[(i + 1) % ring.length];
		return sum + u0 * v1 - u1 * v0;
	}, 0);
	const holes = openings.reduce((sum, [u0, v0, u1, v1]) => sum + (u1 - u0) * (v1 - v0), 0);
	return Math.max(0, twice / 2 - holes);
}

function place(face: HouseFace, { translation, radians }: HousePlacement): HouseFace {
	const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
	const rotate = ([x, y, z]: Vec3): Vec3 => [x * cos - y * sin, x * sin + y * cos, z];
	const [x, y, z] = rotate(face.origin);
	return {
		...face,
		origin: [x + translation[0], y + translation[1], z + translation[2]],
		across: rotate(face.across),
		normal: rotate(face.normal)
	};
}

type Plan = ReturnType<typeof planHouseMaterials>;
type Skin = 'deep' | 'thin';

/** The material a face wears: its body's, or the flat roof tone on a roof face unless the body's
 * pattern wraps over it (MAT-9, MAT-13). */
function materialOf(materials: HouseMaterials, plan: Plan, face: HouseFace) {
	const role = materials.slots[face.slot];
	const body = role ? plan[role] : undefined;
	if (!body) return undefined;
	const wraps = readFamily(body.family).pattern === 'stripe';
	return face.place === 'roof' && role !== 'roof' && !wraps ? plan.roof : body;
}

/** Which faces need a cladding at a level: a printed pattern the level shows, a roof tone, or a
 * deep skin that recesses the openings of a body that has any. Plain walls stay the body's own
 * paint. */
function skinOf(
	material: ModelMaterial,
	face: HouseFace,
	level: SurfaceLevel,
	recessed: boolean
): Skin | undefined {
	if (!readLevelDetail(level).parts) return undefined;
	if (face.place === 'wall' && readLevelDetail(level).openings && recessed) return 'deep';
	if (hasPrintedMarks(material.family, level) || face.place === 'roof') return 'thin';
	return undefined;
}

// Exact arithmetic: a deep skin reaches back to the body face and past both ends of the wall.
function patchOf(face: HouseFace, skin: Skin, budget: number): Patch {
	const [ox, oy, oz] = face.origin;
	const [nx, ny, nz] = face.normal;
	const [ax, ay, az] = face.across;
	const lift = skin === 'deep' ? cladSkinM : cladOffsetM;
	const extend = skin === 'deep' ? cladSkinM : 0;
	return {
		origin: [
			ox + nx * lift - ax * extend,
			oy + ny * lift - ay * extend,
			oz + nz * lift - az * extend
		],
		across: face.across,
		normal: face.normal,
		size: [face.size[0] + 2 * extend, face.size[1]],
		thickness: skin === 'deep' ? cladSkinM : 0,
		backed: false,
		...(face.outline ? { outline: face.outline } : {}),
		openings: face.openings.map(([u0, v0, u1, v1]) => [u0 + extend, v0, u1 + extend, v1] as const),
		budget
	};
}

/** Claddings of the faces that need one at the level (see `projectCladHouse`), each in its
 * body's material from the house's material draw, faces of one body sharing one pattern box, given
 * its share of the budget by area. `house` and `seed` key the draw. */
// Exact arithmetic: seed zero is the default draw.
export function houseCladdings(
	faces: readonly HouseFace[],
	materials: HouseMaterials,
	budget: number,
	level: SurfaceLevel | SurfaceLevelAlias = 'near',
	house = '',
	seed = /* Exact arithmetic: neutral default draw seed. */ 0,
	programmed = false,
	addressed = false
): Cladding[] {
	return claddingsForPlan(
		faces,
		materials,
		planHouseMaterials(materials, house, seed),
		budget,
		lowerLevel(level, undefined),
		programmed,
		addressed
	);
}

function claddingsForPlan(
	faces: readonly HouseFace[],
	materials: HouseMaterials,
	plan: Plan,
	budget: number,
	level: SurfaceLevel,
	programmed: boolean,
	addressed: boolean
): Cladding[] {
	if (!readLevelDetail(level).parts) return [];
	const recessed = new Set(faces.filter(({ openings }) => openings.length).map(({ body }) => body));
	const clad = faces.flatMap((face) => {
		if (programmed && (face.program?.phase === 'retained' || face.program?.use === 'greenhouse'))
			return [];
		const material = materialOf(materials, plan, face);
		if (!material) return [];
		const skin = skinOf(material, face, level, recessed.has(face.body));
		if (!skin) return [];
		const area = faceAreaM2(face);
		return area > 0 ? [{ face, material, skin, area }] : [];
	});
	const total = clad.reduce((sum, { area }) => sum + area, 0);
	return clad.map(({ face, material, skin, area }) => {
		const patch = patchOf(face, skin, Math.floor((budget * area) / total));
		return {
			role: addressed
				? JSON.stringify([face.body, face.program?.use ?? null])
				: programmed && face.program
					? `use:${face.program.use}:${face.slot}`
					: face.slot,
			family: material.family,
			...(material.tone ? { tone: material.tone } : {}),
			body: face.body,
			patch,
			moduleScale: fitModuleScale(material.family, patch)
		};
	});
}

/** Slots a plain house keeps besides its bodies: the ground and the frame that carries capsules. */
const plainKeeps = new Set(['plot', 'court', 'mass', 'frame', 'deck']);

/** Whether a part's slot is drawn at a level: a plain house keeps only its bodies (MAT-15);
 * openings and accents follow the level table. */
function shownAt(level: SurfaceLevel, materials: HouseMaterials) {
	const { openings, accents, parts } = readLevelDetail(level);
	return (slot: string) => {
		if (!parts) {
			const role = materials.slots[slot];
			return plainKeeps.has(slot) || (role !== undefined && role !== 'accent' && slot !== 'rim');
		}
		if (!openings && (slot === 'opening' || slot === 'collar')) return false;
		return accents || slot !== 'accent';
	};
}

function withoutHidden(object: PlaceableObject, level: SurfaceLevel, materials: HouseMaterials) {
	const shown = shownAt(level, materials);
	if (object.parts.every(({ slot }) => shown(slot))) return object;
	return PlaceableObject.create({
		...object,
		parts: object.parts.filter(({ slot }) => shown(slot))
	});
}

type Built = Readonly<{ clad: CladObject; plan: Plan; level: SurfaceLevel }>;
const built = new WeakMap<PlaceableObject, WeakMap<object, WeakMap<object, Map<string, Built>>>>();

/** One house built at one level, cached per object, faces, materials and options, so a display
 * or focus change rebuilds nothing that exists. */
function buildHouse(
	object: PlaceableObject,
	faces: readonly HouseFace[],
	materials: HouseMaterials,
	level: SurfaceLevel,
	options: CladHouseOptions
): Built {
	const byFaces = built.get(object) ?? new WeakMap();
	built.set(object, byFaces);
	const byMaterials = byFaces.get(faces) ?? new WeakMap();
	byFaces.set(faces, byMaterials);
	const cache = byMaterials.get(materials) ?? new Map<string, Built>();
	byMaterials.set(materials, cache);
	const key = JSON.stringify([
		level,
		options.budget,
		options.seed ?? 0,
		options.placement ?? null,
		!!options.program,
		!!options.addressed
	]);
	const found = cache.get(key);
	if (found) return found;
	const placement = options.placement;
	const shown = withoutHidden(object, level, materials);
	const placed = placement ? move(shown, placement.translation, placement.radians) : shown;
	const moved = placement ? faces.map((face) => place(face, placement)) : faces;
	const seed = options.seed ?? 0;
	const plan = planHouseMaterials(materials, object.id, seed);
	const claddings = claddingsForPlan(
		moved,
		materials,
		plan,
		options.budget,
		level,
		!!options.program,
		!!options.addressed
	);
	const result = {
		clad: createClad(placed, claddings, { level }),
		plan,
		level
	};
	cache.set(key, result);
	return result;
}

/** The plain slots of the house: the level's role table, with each body slot that has a role in
 * the house's drawn material as one flat matte tone, grain where the level draws it. */
function plainSurfaces(
	object: PlaceableObject,
	materials: HouseMaterials,
	{ plan, level }: Built,
	table: SurfaceAssignment
): SurfaceAssignment {
	const { grain } = readLevelDetail(level);
	return Object.fromEntries(
		object.slots.map((slot): [string, Surface | undefined] => {
			const own = table[slot];
			const role = materials.slots[slot];
			const material = role && plan[role];
			if (!own || !material) return [slot, own];
			return [slot, { ...readModelSurface(material, 'normal', grain), stroke: own.stroke }];
		})
	);
}

const plainDrawings = new WeakMap<
	PlaceableObject,
	WeakMap<HouseMaterials, Map<string, Drawable[]>>
>();

/** Plain bodies have no cladding or printed marks. Keep each original body's triangle range
 * for crease extraction, including where two touching bodies share edges. */
function projectPlain(
	object: PlaceableObject,
	materials: HouseMaterials,
	{ placement, plainTone, program, seed, addressed }: CladHouseOptions
): Drawable[] {
	const byMaterial = plainDrawings.get(object) ?? new WeakMap();
	plainDrawings.set(object, byMaterial);
	const cached = byMaterial.get(materials) ?? new Map<string, Drawable[]>();
	byMaterial.set(materials, cached);
	const key = JSON.stringify([placement, plainTone, !!addressed]);
	const found = !program && cached.get(key);
	if (found) return [...found];

	const shown = withoutHidden(object, 'plain', materials);
	const placed = placement ? move(shown, placement.translation, placement.radians) : shown;
	const table: SurfaceAssignment = houseLevels.full.surfaces;
	const board = readModelSurface(
		{ family: 'board', tone: plainTone ?? 'white' },
		'normal',
		readLevelDetail('plain').grain
	);
	const plan =
		program && plainTone === undefined ? planHouseMaterials(materials, object.id, seed) : undefined;
	const assignment = Object.fromEntries(
		placed.slots.map((slot) => {
			const surface = Object.hasOwn(table, slot) ? table[slot] : undefined;
			const role = materials.slots[slot];
			const material = role && plan?.[role];
			return [
				slot,
				surface && role
					? {
							...(material
								? readModelSurface(material, 'normal', readLevelDetail('plain').grain)
								: board),
							stroke: surface.stroke
						}
					: surface
			];
		})
	);
	const resolved = resolveSurfaces(placed, assignment).map((drawable, i) => {
		const slot = placed.parts[i].slot;
		const body = materials.slots[slot] !== undefined;
		return paintHousePhase(
			body ? { ...drawable, creaseAngleRad: plainCreaseRad } : drawable,
			program
		);
	});
	const drawables = addressed
		? resolved
		: groupPlainDrawables(resolved, placed, materials, assignment, program);
	if (!program) cached.set(key, drawables);
	return [...drawables];
}

function groupPlainDrawables(
	resolved: Drawable[],
	object: PlaceableObject,
	materials: HouseMaterials,
	assignment: SurfaceAssignment,
	program: ProgramDrawing | undefined
) {
	const groups = new Map<string, Drawable[]>();
	for (const [i, drawable] of resolved.entries()) {
		const slot = object.parts[i].slot;
		const body = materials.slots[slot] !== undefined;
		const address = program?.parts.get(drawable.id);
		const key = JSON.stringify([body, assignment[slot], address?.program, address?.storeySpan]);
		const group = groups.get(key);
		if (group) group.push(drawable);
		else groups.set(key, [drawable]);
	}
	return Array.from(groups.values(), mergeHouseDrawables);
}

/** Keeps each body's triangle range for crease extraction in a merged drawing. */
function mergeHouseDrawables(group: Drawable[]): Drawable {
	const [first] = group;
	if (group.length === 1) return first;
	const positions: number[] = [];
	const indices: number[] = [];
	const creaseGroups: number[] = [];
	for (const { shape } of group) {
		const src = shapeArrays(shape);
		const offset = positions.length / 3;
		for (const value of src.positions) positions.push(value);
		for (const index of src.indices) indices.push(index + offset);
		creaseGroups.push(indices.length);
	}
	return { ...first, shape: { kind: 'mesh', positions, indices }, creaseGroups };
}

/** Draws a house object as a model (MAT-3) at one display level. By default a house is plain: its
 * bodies in white board or the requested matte tint, without parts, openings or patterns (MAT-15). A
 * requested level (`options.level`, at most the display level's own) grants detail: far adds the
 * roof tone, rims and large graphic patterns, mid openings, near patterns, grain, joints and the
 * accent, each body in its drawn material, painted through `paintClad`. Builds are cached per house, faces, materials and options.
 * Cladding drawables get IDs under the object's ID. Returns the drawables and the cladding
 * triangle count; `hidden` draws nothing. */
// Exact arithmetic: an empty drawing has no triangles.
export function projectCladHouse(
	object: PlaceableObject,
	faces: readonly HouseFace[],
	materials: HouseMaterials,
	display: DisplayLevel,
	options: CladHouseOptions
): Readonly<{ drawables: Drawable[]; triangles: number }> {
	const { surfaces, hatch, fillAlpha } = houseLevels[display];
	const own = readSurfaceLevel(display);
	if (!surfaces || !own)
		return {
			drawables: [],
			triangles: /* Exact arithmetic: empty projection has zero triangles. */ 0
		};
	const level = lowerLevel(own, options.level ?? 'plain');
	if (display === 'full' && level === 'plain')
		return {
			drawables: projectPlain(object, materials, options),
			triangles: /* Exact arithmetic: plain projection has no cladding triangles. */ 0
		};
	const house = buildHouse(object, faces, materials, level, options);
	// Only the full display paints model materials; the other displays keep their stock looks.
	const plain =
		display === 'full'
			? plainSurfaces(object, materials, house, surfaces)
			: Object.fromEntries(
					object.slots.map((slot) => [slot, (surfaces as SurfaceAssignment)[slot]])
				);
	const ownParts = new Map(object.parts.map(({ id, slot }) => [id, slot]));
	const drawables = paintClad(house.clad, 'normal', plain).map((drawable): Drawable => {
		const slot = ownParts.get(drawable.id);
		const token =
			slot === undefined && options.program
				? useColorOfCladding(drawable.id, options.addressed)
				: undefined;
		const drawing = {
			...drawable,
			id: slot !== undefined ? drawable.id : `${object.id}/${drawable.id}`,
			...(options.program ? { preserveColor: undefined } : {}),
			...(slot !== undefined && hatch ? { hatch } : {}),
			...(fillAlpha < 1 ? { fillAlpha, occlude: true } : {}),
			...(token ? { useColor: token } : {})
		};
		return slot !== undefined && display === 'full'
			? paintHousePhase(drawing, options.program)
			: drawing;
	});
	return { drawables, triangles: house.clad.triangles };
}

function useColorOfCladding(id: string, addressed?: boolean) {
	const role = decodeURIComponent(id.split('/')[0]);
	const use = addressed
		? (JSON.parse(role) as readonly [string, string | null])[1]
		: role.startsWith('use:')
			? role.split(':')[1]
			: undefined;
	return use && Object.hasOwn(houseUseColors, use)
		? houseUseColors[use as keyof typeof houseUseColors]
		: undefined;
}
