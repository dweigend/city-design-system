import { defaults } from '../../../config/house-projection';
import {
	crossProduct,
	displacement,
	isFiniteVector,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { createPackedMesh, move, type Shape } from '../../core/object';
import { buildSquareBar, readBodyDressPatch } from '../../domain/house-dress';
import {
	buildSurface,
	hasPrintedMarks,
	readLevelDetail,
	readPatchArea
} from '../../domain/material';
import { memberSections } from '../../domain/structure';
import type { FrameBar } from '../../world/architecture-structure';
import { buildAssetResult } from '../../world/asset-registry';
import type {
	DressSurface,
	HouseAssetGeometry,
	HouseBodyGeometry,
	HouseBuild,
	HouseFieldGeometry,
	SlotOverrides,
	StyleId
} from '../../world/house';
import {
	readMaterialSurface,
	readModelSurface,
	shapeArrays,
	type Drawable,
	type ModelTone,
	type Surface
} from '../surface';
import { meshHouseFaces } from './build-mesh';
import { readBuildSurface } from './build-surfaces';
import { houseMaterials, planHouseMaterials, type HouseMaterials } from './materials';

/** The world-meter translation after a rotation in radians about world Z. */
export type HousePlacement = Readonly<{ translation: Vec3; radians: number }>;

type Detail = 'far' | 'mid' | 'near';

/** A stable ID prefix, model palette inputs, surface detail (near by default), and optional
 * rotation about world Z followed by a translation in meters. Slot overrides accept model
 * materials or the style's role names. Unsupported values leave the default in place. */
export type HouseBuildProjectionOptions = Readonly<{
	id?: string;
	style?: StyleId;
	seed?: number;
	slots?: SlotOverrides;
	detail?: Detail;
	placement?: HousePlacement;
	plainTone?: ModelTone;
	/** Optional shared cap for procedural markings on otherwise unadorned exterior faces. */
	claddingBudget?: number;
}>;

type ReadSurface = ReturnType<typeof readBuildSurface>;
type Draw = (
	id: string,
	shape: Shape,
	surface: Surface,
	details?: Pick<Drawable, 'strokeSegments' | 'creaseAngleRad'>
) => void;

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;
const zero: Vec3 = /* Exact arithmetic: the origin does not translate the house. */ [0, 0, 0];

function readTransform({ translation, radians }: HousePlacement) {
	if (!isFiniteVector(translation, xyz) || !Number.isFinite(radians))
		throw new RangeError('Expected finite house placement');
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	return ([x, y, z]: Vec3): Vec3 => sum([x * cos - y * sin, x * sin + y * cos, z], translation);
}

function mapPositions(positions: ArrayLike<number>, mapPoint: (point: Vec3) => Vec3) {
	const packed = new Float64Array(positions.length);
	for (let i = 0; i < positions.length; i += xyz)
		packed.set(mapPoint([positions[i], positions[i + 1], positions[i + 2]]), i);
	return packed;
}

function drawBody(body: HouseBodyGeometry, surface: ReadSurface, draw: Draw) {
	const id = 'bodies/' + body.id;
	const groups = new Map<string, HouseBodyGeometry['faces'][number][]>();
	for (const face of body.faces) {
		const group = groups.get(face.slot);
		if (group) group.push(face);
		else groups.set(face.slot, [face]);
	}
	if (!groups.size) {
		const shape = meshHouseFaces(body.polygonalFaces.map((outerM) => ({ outerM })));
		if (shape) draw(id, shape, surface(body.slot), { creaseAngleRad: defaults.plainCreaseRad });
	}
	for (const [slot, faces] of groups) {
		const shape = meshHouseFaces(faces);
		if (shape)
			draw(`${id}/${slot}`, shape, surface(slot), { creaseAngleRad: defaults.plainCreaseRad });
	}
}

function drawPolygons(
	layer: string,
	parts: readonly Pick<DressSurface, 'id' | 'slot' | 'faces'>[],
	surface: ReadSurface,
	draw: Draw
) {
	for (const { id, slot, faces } of parts) {
		const shape = meshHouseFaces(faces.map((outerM) => ({ outerM })));
		if (shape) draw(`${layer}/${id}`, shape, surface(slot));
	}
}

function drawBars(
	layer: 'frameBars' | 'structureBars',
	bars: readonly FrameBar[],
	surface: ReadSurface,
	draw: Draw
) {
	const fallback = layer === 'frameBars' ? 'frame' : 'structure';
	for (const { id, from, to, role } of bars) {
		if (from.every((value, axis) => value === to[axis])) continue;
		const section = layer === 'structureBars' && role !== 'brace' ? 'heavy' : 'light';
		const shape = meshHouseFaces(
			buildSquareBar(from, to, memberSections[section].widthM).map((outerM) => ({ outerM }))
		);
		if (shape) draw(`${layer}/${id}`, shape, surface(role, fallback));
	}
}

function drawField(field: HouseFieldGeometry, detail: Detail, surface: ReadSurface, draw: Draw) {
	const { family, meshes, moduleScale, lines } = field.surface;
	const face = meshes.get('face');
	if (!face?.indices.length) return;
	const point = (index: number): Vec3 => [
		face.positions[index * xyz],
		face.positions[index * xyz + 1],
		face.positions[index * xyz + 2]
	];
	const [a, b, c] = face.indices;
	const normal = crossProduct(displacement(point(a), point(b)), displacement(point(a), point(c)));
	const offset = normal.every((value) => value === 0)
		? zero
		: scaled(unitVector(normal), defaults.cladOffsetM);
	const lift = (point: Vec3) => sum(point, offset);
	const { grain, joints } = readLevelDetail(detail);
	for (const [slot, { positions, indices }] of meshes) {
		if (!indices.length || (slot === 'mark' && !hasPrintedMarks(family, detail, moduleScale)))
			continue;
		const finish =
			slot === 'face'
				? surface(field.slot, 'body', readModelSurface({ family }, 'normal', grain))
				: readMaterialSurface(family, slot, 'normal');
		const shape = createPackedMesh({
			positions: mapPositions(positions, lift),
			indices: Uint32Array.from(indices)
		});
		const drawJoints = slot === 'face' && joints && lines.length > 0;
		draw(
			`fields/${field.id}/${slot}`,
			shape,
			drawJoints ? { ...finish, stroke: surface('opening').stroke } : finish,
			{ strokeSegments: drawJoints ? Array.from(mapPositions(lines, lift)) : [] }
		);
	}
}

function drawModelCladding(
	bodies: readonly HouseBodyGeometry[],
	style: StyleId,
	id: string,
	seed: number | undefined,
	detail: Detail,
	budget: number,
	palette: ReadSurface,
	draw: Draw
) {
	const materials: HouseMaterials = houseMaterials[style];
	const plan = planHouseMaterials(materials, id, seed);
	const patches = bodies.flatMap((body) =>
		body.faces.flatMap((face, index) => {
			if (face.role !== 'exterior' || readLoopAreaVector(face.outerM)[2] < 0) return [];
			const role = Object.hasOwn(materials.slots, face.slot)
				? materials.slots[face.slot]
				: undefined;
			const material = role && plan[role];
			if (!material || !hasPrintedMarks(material.family, detail)) return [];
			try {
				const patch = readBodyDressPatch(face);
				const area = readPatchArea(patch);
				return area > 0
					? [
							{
								body: body.id,
								slot: face.slot,
								key: `bodies/${body.id}/${face.slot}/cladding/${index}`,
								patch,
								area,
								material
							}
						]
					: [];
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
				return [];
			}
		})
	);
	const area = patches.reduce((sum, patch) => sum + patch.area, 0);
	for (const { body, slot, key, patch, area: faceArea, material } of patches) {
		const limit = Math.floor((budget * faceArea) / area);
		if (limit <= 0) continue;
		const surface = buildSurface(material.family, { ...patch, budget: limit }, { level: detail });
		drawField(
			{ id: key, body, slot, areaM2: faceArea, surface },
			detail,
			palette,
			(id, shape, surface, details) => draw(id.slice('fields/'.length), shape, surface, details)
		);
	}
}

function drawAsset(asset: HouseAssetGeometry, surface: ReadSurface, draw: Draw) {
	const { asset: name, id, positionM, yaw, seed } = asset;
	const { object, metadata } = buildAssetResult(
		name,
		{ kind: 'ground', point: positionM },
		{},
		seed
	);
	const rotatedOrigin = yaw
		? readTransform({ radians: yaw, translation: zero })(positionM)
		: positionM;
	const placed = yaw ? move(object, displacement(rotatedOrigin, positionM), yaw) : object;
	for (const part of placed.parts) {
		const material = metadata?.[part.slot];
		const authored = material && readMaterialSurface(material.family, material.role, 'normal');
		const finish = surface(part.slot, asset.slot, authored);
		draw(`assets/${id}/${part.id}`, part.shape, finish);
	}
}

/** Projects a detached house build to stage drawables in world XYZ meters (Z up).
 * Near keeps every layer, mid keeps openings and rims, and far keeps the larger features.
 * The stage owns mesh creation and disposal. */
export function projectHouseBuild(
	{ geometry }: HouseBuild,
	{
		id,
		style = 'neutral',
		seed,
		slots = {},
		detail = 'near',
		placement,
		plainTone,
		claddingBudget
	}: HouseBuildProjectionOptions = {}
): Drawable[] {
	const { bodies, shells, spans, frameBars, structureBars, dress } = geometry;
	const palette = plainTone
		? () => readModelSurface({ family: 'board', tone: plainTone }, 'normal')
		: readBuildSurface(style, id ?? '', seed, slots, detail);
	const transform = placement && readTransform(placement);
	const drawables: Drawable[] = [];
	const draw: Draw = (key, shape, surface, details = {}) => {
		if (transform) {
			const { positions, indices } = shapeArrays(shape);
			shape = createPackedMesh({
				positions: mapPositions(positions, transform),
				indices: Uint32Array.from(indices)
			});
			if (details.strokeSegments)
				details = {
					...details,
					strokeSegments: Array.from(mapPositions(details.strokeSegments, transform))
				};
		}
		drawables.push({
			...surface,
			...details,
			id: id ? `${id}/${key}` : key,
			shape
		});
	};
	for (const body of bodies) drawBody(body, palette, draw);
	if (plainTone) return drawables;
	if (claddingBudget && !dress.fields.length)
		drawModelCladding(bodies, style, id ?? '', seed, detail, claddingBudget, palette, draw);
	drawPolygons('shells', shells, palette, draw);
	drawPolygons('spans', spans, palette, draw);
	drawBars('frameBars', frameBars, palette, draw);
	drawBars('structureBars', structureBars, palette, draw);
	drawPolygons('roofs', dress.roofs, palette, draw);
	if (detail !== 'far') drawPolygons('rims', dress.rims, palette, draw);
	drawPolygons('canopies', dress.canopies, palette, draw);
	if (detail !== 'far') drawPolygons('openings', dress.openings, palette, draw);
	for (const field of dress.fields) drawField(field, detail, palette, draw);
	drawPolygons('plantings', dress.plantings, palette, draw);
	for (const asset of dress.assets) drawAsset(asset, palette, draw);
	return drawables;
}
