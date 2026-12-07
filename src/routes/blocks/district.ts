import { defaults } from '../../config/blocks-board';
import type { Vec3 } from '../../lib/core/geometry';
import { parcelEdgeId } from '../../lib/domain/cell-space';
import {
	createClad,
	type Cladding,
	type Patch,
	type Rect,
	type SurfaceLevel
} from '../../lib/domain/material';
import { paintClad, projectGrove, type Drawable } from '../../lib/scene/surface';
import { buildAsset } from '../../lib/world/asset-registry';
import {
	districtGrid,
	grove,
	groundSlots,
	houses,
	readGroundSlot,
	tilePatch,
	type Cells,
	type ElementId,
	type House
} from './grid';
import type { SlotId, SlotMaterials } from './materials';

const {
	districtCellM: cell,
	districtCurbM: curb,
	districtStoreyM: storey,
	districtWallM: wall,
	districtWindowM: [windowWidth, windowHeight],
	districtWindowSillM: sill,
	districtSeed: seed,
	districtDimAmount: dimAmount
} = defaults;

/** Window openings in one wall patch for the storeys from `from` up. */
function windows(width: number, from: number, storeys: number): Rect[] {
	const count = Math.floor(width / storey);
	const pitch = width / count;
	const rects: Rect[] = [];
	for (let level = from; level < storeys; level++)
		for (let index = 0; index < count; index++) {
			const left = (index + 0.5) * pitch - windowWidth / 2;
			const bottom = (level - from) * storey + sill;
			rects.push([left, bottom, left + windowWidth, bottom + windowHeight]);
		}
	return rects;
}

/** The four walls of a box from `base` to `top`, counter-clockwise from the south face. */
function walls(
	[x0, y0, x1, y1]: readonly [number, number, number, number],
	base: number,
	top: number,
	openings: (width: number) => Rect[] | undefined
): Patch[] {
	const height = top - base;
	const sides: readonly [Vec3, Vec3, Vec3, number][] = [
		[[x0, y0, base], [1, 0, 0], [0, -1, 0], x1 - x0],
		[[x1, y0, base], [0, 1, 0], [1, 0, 0], y1 - y0],
		[[x1, y1, base], [-1, 0, 0], [0, 1, 0], x1 - x0],
		[[x0, y1, base], [0, -1, 0], [-1, 0, 0], y1 - y0]
	];
	return sides.map(([origin, across, normal, width]) => {
		const holes = openings(width);
		return {
			origin,
			across,
			normal,
			size: [width, height],
			thickness: wall,
			...(holes?.length ? { openings: holes } : {})
		};
	});
}

function houseCladdings(house: House, materials: SlotMaterials): Cladding[] {
	const [x, y, w, h] = house.cells;
	const box = [x * cell, y * cell, (x + w) * cell, (y + h) * cell] as const;
	const plinthTop = house.plinth * storey;
	const top = house.storeys * storey;
	const clad = (slot: SlotId, patch: Patch, body: string): Cladding => ({
		role: slot,
		body,
		patch,
		...materials[slot]
	});
	const upper = walls(box, plinthTop, top, (width) =>
		house.windows ? windows(width, house.plinth, house.storeys) : undefined
	).map((patch) => clad(house.walls, patch, 'upper'));
	const plinth = house.plinth
		? walls(box, 0, plinthTop, () => undefined).map((patch) => clad('plinth', patch, 'plinth'))
		: [];
	const roof = clad(
		'roof',
		{
			origin: [box[0], box[1], top],
			across: [1, 0, 0],
			normal: [0, 0, 1],
			size: [box[2] - box[0], box[3] - box[1]],
			thickness: wall
		},
		'upper'
	);
	return [...plinth, ...upper, roof];
}

/** One drawable of the cut-out with the element and role slot it belongs to. */
export type DistrictPart = Readonly<{ drawable: Drawable; element: ElementId; slot?: SlotId }>;

/** Build options: the surface level and the pattern scale of every cladding. */
export type DistrictOptions = Readonly<{ level: SurfaceLevel; moduleScale: number }>;

function paint(
	element: ElementId,
	claddings: readonly Cladding[],
	footprint: Cells,
	options: DistrictOptions
): DistrictPart[] {
	const clad = createClad(
		{
			id: element,
			footprint: { width: footprint[2] * cell, depth: footprint[3] * cell },
			anchors: []
		},
		claddings,
		{ ...options, seed }
	);
	return paintClad(clad, 'normal').map((drawable) => ({
		drawable: { ...drawable, id: `${element}/${drawable.id}` },
		element,
		// Clad part IDs start with the role, which is the slot.
		slot: drawable.id.split('/')[0] as SlotId
	}));
}

function groundParts(materials: SlotMaterials, options: DistrictOptions): DistrictPart[] {
	const [columns, rows] = districtGrid;
	const bySlot = new Map<SlotId, Cladding[]>();
	for (let cy = 0; cy < rows; cy++)
		for (let cx = 0; cx < columns; cx++) {
			const slot = readGroundSlot(cx, cy);
			if (!slot) continue;
			const list = bySlot.get(slot) ?? [];
			list.push({ role: slot, patch: tilePatch(cx, cy, slot), ...materials[slot] });
			bySlot.set(slot, list);
		}
	return groundSlots.flatMap((slot) =>
		paint(slot, bySlot.get(slot) ?? [], [0, 0, columns, rows], options)
	);
}

function groveParts(): DistrictPart[] {
	const [x, y, w, h] = grove;
	const at = (u: number, v: number) => [(x + u) * cell, (y + v) * cell] as const;
	const object = buildAsset(
		'park/grove',
		{
			kind: 'parcel',
			parcel: {
				id: 'grove',
				corners: [
					{ id: 'a', position: at(0, 0) },
					{ id: 'b', position: at(w, 0) },
					{ id: 'c', position: at(w, h) },
					{ id: 'd', position: at(0, h) }
				],
				frontage: [parcelEdgeId('a', 'b')],
				baseZ: curb,
				storeyCount: 1
			}
		},
		{},
		seed
	);
	// The lawn tiles below carry the ground; the grove adds its trees, which keep their own
	// model materials and cannot be picked.
	return projectGrove(object)
		.filter(({ id }) => id !== 'lawn')
		.map((drawable) => ({
			drawable: { ...drawable, id: `grove/${drawable.id}` },
			element: 'lawn'
		}));
}

/** Builds the cut-out with the given slot materials. The same inputs give the same parts. */
export function buildDistrict(materials: SlotMaterials, options: DistrictOptions): DistrictPart[] {
	return [
		...groundParts(materials, options),
		...groveParts(),
		...houses.flatMap((house) =>
			paint(house.id, houseCladdings(house, materials), house.cells, options)
		)
	];
}

/** The element shown for a slot chosen in the sidebar: the current element when it carries the
 * slot, otherwise the first element that does. */
export function readSlotElement(parts: readonly DistrictPart[], slot: SlotId, current?: ElementId) {
	const carriers = parts.filter((part) => part.slot === slot);
	if (carriers.some((part) => part.element === current)) return current;
	return carriers[0]?.element;
}

/** Drawables of the whole cut-out or of one element. Parts outside the selected slot mix toward
 * the paper so the selection reads at a glance. */
export function presentDistrict(
	parts: readonly DistrictPart[],
	selected: SlotId | undefined,
	element?: ElementId
): Drawable[] {
	return parts
		.filter((part) => element === undefined || part.element === element)
		.map(({ drawable, slot }) =>
			selected === undefined || slot === selected
				? drawable
				: { ...drawable, colorMix: { token: '--paper', amount: dimAmount } }
		);
}

/** Pick targets of every visible filled part, optionally of one element only, so a part in
 * front hides the parts behind it even when it carries no editable slot. */
export function readPickTargets(parts: readonly DistrictPart[], element?: ElementId) {
	return parts
		.filter(({ drawable }) => drawable.fillVisible !== false && drawable.visible !== false)
		.filter((part) => element === undefined || part.element === element)
		.map((part) => ({ value: part, shape: part.drawable.shape }));
}
