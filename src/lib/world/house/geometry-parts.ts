import { displacement, type Vec3 } from '../../core/geometry';
import { createPackedMesh, move, type Part } from '../../core/object';
import { buildSquareBar } from '../../domain/house-dress';
import type { FamilySlot } from '../../domain/material';
import { memberSections } from '../../domain/structure';
import { buildGroundAsset, type SpecimenMaterials } from '../ground-assets';
import type {
	DressSurface,
	HouseAssetGeometry,
	HouseBuild,
	HouseFieldGeometry,
	HouseGeometry
} from './contract';
import { meshHouseFaces } from './geometry-mesh';

type PolygonLayer = 'shells' | 'spans' | 'roofs' | 'rims' | 'canopies' | 'openings' | 'plantings';
type BarLayer = 'frameBars' | 'structureBars';
export type HouseGeometryPart = Part &
	(
		| { layer: 'bodies'; body: string }
		| { layer: PolygonLayer; body?: string }
		| { layer: BarLayer; fallback: 'frame' | 'structure' }
		| { layer: 'fields'; field: HouseFieldGeometry; channel: FamilySlot }
		| { layer: 'assets'; fallback: string; material?: SpecimenMaterials[string] }
	);

export type HouseFieldPart = Extract<HouseGeometryPart, { layer: 'fields' }>;

function* readBodyParts(bodies: HouseGeometry['bodies']): Iterable<HouseGeometryPart> {
	for (const { id, slot, faces, polygonalFaces } of bodies) {
		const prefix = 'bodies/' + id;
		if (!faces.length) {
			const shape = meshHouseFaces(polygonalFaces.map((outerM) => ({ outerM })));
			if (shape) yield { id: prefix, slot, shape, layer: 'bodies', body: id };
		}
		for (const [slot, group] of Map.groupBy(faces, (face) => face.slot)) {
			const shape = meshHouseFaces(group);
			if (shape) yield { id: `${prefix}/${slot}`, slot, shape, layer: 'bodies', body: id };
		}
	}
}

function* readPolygons(
	layer: PolygonLayer,
	parts: readonly (Pick<DressSurface, 'id' | 'slot' | 'faces'> & { body?: string })[]
): Iterable<HouseGeometryPart> {
	for (const { id, slot, faces, body } of parts) {
		const shape = meshHouseFaces(faces.map((outerM) => ({ outerM })));
		if (shape) yield { id: `${layer}/${id}`, slot, shape, layer, body };
	}
}

function* readBars(layer: BarLayer, bars: HouseGeometry['frameBars']): Iterable<HouseGeometryPart> {
	const fallback = layer === 'frameBars' ? 'frame' : 'structure';
	for (const { id, from, to, role } of bars) {
		if (from.every((value, axis) => value === to[axis])) continue;
		const section = layer === 'structureBars' && role !== 'brace' ? 'heavy' : 'light';
		const shape = meshHouseFaces(
			buildSquareBar(from, to, memberSections[section].widthM).map((outerM) => ({ outerM }))
		);
		if (shape) yield { id: `${layer}/${id}`, slot: role, shape, layer, fallback };
	}
}

/** Reads the packed face and marking meshes of a dress field in world meters, in channel order. */
export function* readHouseFieldParts(field: HouseFieldGeometry): Iterable<HouseFieldPart> {
	if (!field.surface.meshes.get('face')?.indices.length) return;
	for (const [channel, { positions, indices }] of field.surface.meshes) {
		if (!indices.length) continue;
		yield {
			id: `fields/${field.id}/${channel}`,
			slot: channel === 'face' ? field.slot : channel,
			shape: createPackedMesh({
				positions: Float64Array.from(positions),
				indices: Uint32Array.from(indices)
			}),
			layer: 'fields',
			field,
			channel
		};
	}
}

function* readAssetParts({
	id,
	asset,
	positionM,
	yaw,
	seed,
	slot
}: HouseAssetGeometry): Iterable<HouseGeometryPart> {
	const { object, metadata } = buildGroundAsset(
		asset,
		{ kind: 'ground', point: positionM },
		{},
		seed
	);
	const [x, y, z] = positionM;
	const rotated: Vec3 = [
		x * Math.cos(yaw) - y * Math.sin(yaw),
		x * Math.sin(yaw) + y * Math.cos(yaw),
		z
	];
	const placed = yaw ? move(object, displacement(rotated, positionM), yaw) : object;
	for (const part of placed.parts)
		yield {
			...part,
			id: `assets/${id}/${part.id}`,
			layer: 'assets',
			fallback: slot,
			material: metadata?.[part.slot]
		};
}

/** Iterates addressable slot geometry in draw order, retaining body holes and dress channels.
 * Meshes are detached in world XYZ meters. The optional filter skips unneeded layers before meshing. */
export function* readHouseGeometryParts(
	{ geometry }: HouseBuild,
	includes: (layer: HouseGeometryPart['layer']) => boolean = () => true
): Iterable<HouseGeometryPart> {
	const { bodies, shells, spans, frameBars, structureBars, dress } = geometry;
	if (includes('bodies')) yield* readBodyParts(bodies);
	if (includes('shells')) yield* readPolygons('shells', shells);
	if (includes('spans')) yield* readPolygons('spans', spans);
	if (includes('frameBars')) yield* readBars('frameBars', frameBars);
	if (includes('structureBars')) yield* readBars('structureBars', structureBars);
	if (includes('roofs')) yield* readPolygons('roofs', dress.roofs);
	if (includes('rims')) yield* readPolygons('rims', dress.rims);
	if (includes('canopies')) yield* readPolygons('canopies', dress.canopies);
	if (includes('openings')) yield* readPolygons('openings', dress.openings);
	if (includes('fields')) for (const field of dress.fields) yield* readHouseFieldParts(field);
	if (includes('plantings')) yield* readPolygons('plantings', dress.plantings);
	if (includes('assets')) for (const asset of dress.assets) yield* readAssetParts(asset);
}
