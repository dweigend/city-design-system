import { defaults } from '../../../config/surface';
import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { PlaceableObject, Shape } from '../../core/object';
import type { SurfaceLevel } from '../../domain/material';

/** Surface finish, with line reserved for pencil outlines and shadow for flat ground shade that
 * darkens what lies below it without stacking. */
export type Finish = 'matte' | 'gloss' | 'glass' | 'line' | 'terrain' | 'shadow';

/** A surface's semantic treatment in Drawing and Transparency. */
export type SurfaceRole = 'body' | 'structure' | 'flow' | 'accent' | 'diagnostic' | 'ground';

/** Clear panes retain their thin appearance in the stage's paper treatments. */
export const clearGlazingOpacity = '--alpha-clear-glazing';

/** Highest model surface detail allowed by the horizontal view span in meters. */
export function readSurfaceDistanceLevel(viewSpanM: number): SurfaceLevel {
	if (!Number.isFinite(viewSpanM) || viewSpanM <= 0)
		throw new RangeError('Expected a finite positive view span in meters');
	const [near, mid] = defaults.surfaceDetailViewSpansM;
	if (viewSpanM <= near) return 'near';
	return viewSpanM <= mid ? 'mid' : 'far';
}

/** One CSS color token and finish for a slot. Flat fills retain the token color on all faces. */
export type Surface = Readonly<{
	color: `--${string}`;
	finish: Finish;
	surfaceRole?: SurfaceRole;
	flat?: boolean;
	/** Keeps the authored fill color when the display applies its paper veil. */
	preserveColor?: boolean;
	opacity?: `--alpha-${string}`;
	/** Grain of a model material (MAT-8): its Oklab lightness swing and primary cell size
	 * in world meters. */
	grain?: Readonly<{ amount: number; cellM: number }>;
	stroke?: Readonly<{
		color: `--${string}`;
		width: number;
		opacity: number;
		/** Share of the opacity kept where a body in front hides the stroke; 0 omits hidden lines. */
		hidden?: number;
		/** Share of the opacity the farthest stroke of the picture loses, so depth reads. */
		recede?: number;
	}>;
}>;

/** Horizontal offsets in local meters, x and y per fill vertex and per explicit stroke endpoint.
 * The stage moves the retained geometry by `amount` times the offsets without rebuilding it. */
export type Warp = Readonly<{
	fill: readonly number[];
	stroke?: readonly number[];
	amount: number;
}>;

/** Explicit lookup of surfaces by slot name. */
export type SurfaceAssignment = Readonly<Record<string, Surface | undefined>>;

/** South-first terrain samples. Each texel stores height, XY gradients, and signed bank distance. */
export type TerrainField = Readonly<{
	columns: number;
	rows: number;
	width: number;
	depth: number;
	/** Supply a new array when a field's samples change. */
	samples: Float32Array;
	/** Opts a fixed, indexed terrain mesh with planar XY vertices into field elevation.
	 * The mesh and field share a centered metric frame. Keep the shape by reference across edits.
	 * The optional epoch has the same layout as samples. */
	displacement?: Readonly<{
		epoch?: Float32Array;
		/** Portion of the second epoch to display, clamped to [0, 1]. */
		blend?: number;
	}>;
}>;

/** One part’s id, geometry and surface. Height scale recovers true contour elevations.
 * Explicit strokes are packed XYZ endpoint pairs in local meters. Vertical scale transforms fill and stroke positions around the same pivot. */
export type Drawable = Surface &
	Readonly<{
		id: string;
		shape: Shape;
		/** Optional authored palette token for a view that reveals the part's use. */
		useColor?: `--${string}`;
		heightScale?: number;
		terrainField?: TerrainField;
		boundaryStroke?: boolean;
		/** Fold angle in radians for mesh hairlines, including on landscape stages. */
		creaseAngleRad?: number;
		/** Exclusive mesh index ends of independent bodies for crease extraction. */
		creaseGroups?: readonly number[];
		strokeSegments?: readonly number[];
		visible?: boolean;
		/** Inclusive birth and optional exclusive death on the stage timeline. */
		time?: Readonly<{ born: number; died?: number }>;
		fillVisible?: boolean;
		fillAlpha?: number;
		colorMix?: Readonly<{ token: `--${string}`; amount: number }>;
		/** Z scale about a pivot in meters, followed by an optional translation in meters. */
		vertical?: Readonly<{ scale: number; pivot: number; offset?: number }>;
		/** Keeps the half-space normal · displayed world position + constant <= 0. */
		section?: Readonly<{ normal: Vec3; constant: number }>;
		/** A translucent fill still hides what lies behind it from strokes, and only its front
		 * layer is tinted. */
		occlude?: boolean;
		/** Strength from 0 to 1 of pencil hatching on the faces turned from the sun. */
		hatch?: number;
		/** Oklab lightness offsets of the roof, the lit wall and the wall in shade.
		 * The stage interpolates the grazing wall value from the two wall offsets. */
		faces?: Readonly<{ top: number; lit: number; shadow: number }>;
		warp?: Warp;
	}>;

type FlowColor = `--cat-${'living' | 'health' | 'mobility' | 'business' | 'nature'}`;

/** The house's neutral stock assignment, with one explicit finish per slot. */
export const existing = Object.freeze({
	plinth: Object.freeze({ color: '--ground-plinth', finish: 'matte' }),
	door: Object.freeze({ color: '--ink-3', finish: 'matte' }),
	wall: Object.freeze({ color: '--paper-2', finish: 'matte' }),
	roof: Object.freeze({ color: '--paper-3', finish: 'matte' }),
	glass: Object.freeze({ color: '--line', finish: 'glass' })
} satisfies SurfaceAssignment);

/** Paper ground and the pale step of the existing water color. */
export const landscape = Object.freeze({
	ground: Object.freeze({ color: '--paper-2', finish: 'terrain' }),
	earth: Object.freeze({ color: '--river-earth', finish: 'matte' }),
	water: Object.freeze({ color: '--river-water', finish: 'matte', flat: true }),
	drainage: Object.freeze({ color: '--blueprint', finish: 'matte', flat: true }),
	'water-section': Object.freeze({ color: '--river-section', finish: 'matte', flat: true })
} satisfies SurfaceAssignment);

/** Regional landscape with material bands on the cut faces. */
export const stratifiedLandscape = Object.freeze({
	ground: landscape.ground,
	earth: Object.freeze({ color: '--sediment-bedrock', finish: 'matte' }),
	limestone: Object.freeze({ color: '--sediment-limestone', finish: 'matte' }),
	sandstone: Object.freeze({ color: '--sediment-sandstone', finish: 'matte' }),
	humus: Object.freeze({ color: '--sediment-humus', finish: 'matte' }),
	water: landscape.water,
	'water-section': landscape['water-section']
} satisfies SurfaceAssignment);

const districtEnvelope = {
	finish: 'matte',
	stroke: {
		color: '--district-edge',
		width: defaults.districtEnvelopeStrokePx,
		opacity: defaults.districtEnvelopeStrokeOpacity
	}
} as const;

/** Three saturated lightness steps of blueprint, light to deep, for the detached, block and
 * high-rise center districts, all well below the pale water in value and above it in chroma, with
 * a deep blueprint hairline. The shaded, opaque fill keeps the kinds apart in plan and in height.
 * Their ground shade darkens the paper without stacking. */
export const districtSurfaces = Object.freeze({
	detached: { ...districtEnvelope, color: '--district-detached' },
	block: { ...districtEnvelope, color: '--district-block' },
	center: { ...districtEnvelope, color: '--district-center' },
	shadow: { color: '--ground-shadow', finish: 'shadow', flat: true }
} as const satisfies SurfaceAssignment);

/** Fine pencil lines and small joints for the coarse carrier. */
export const planningStudy = Object.freeze({
	lattice: {
		color: '--ink-2',
		finish: 'matte',
		flat: true,
		stroke: {
			color: '--ink-2',
			width: defaults.planningLatticeStrokePx,
			opacity: defaults.planningLatticeStrokeOpacity
		}
	}
} as const satisfies SurfaceAssignment);

/** Plan overlays by slot: the dry plan grid in graphite, the edges of its water cells in the water
 * hue, selected crossings in path pink, and the lane, parcel and public ground overlays. */
export const planOverlaySurfaces = Object.freeze({
	parcelGround: { color: '--paper-2', finish: 'matte', flat: true },
	plan: {
		color: '--ink-2',
		finish: 'matte',
		stroke: {
			color: '--ink-2',
			width: defaults.cityPlanStrokePx,
			opacity: defaults.cityPlanStrokeOpacity
		}
	},
	'water-cells': {
		color: '--river-section',
		finish: 'matte',
		stroke: {
			color: '--river-section',
			width: defaults.cityWaterCellStrokePx,
			opacity: defaults.cityWaterCellStrokeOpacity
		}
	},
	crossings: {
		color: '--path',
		finish: 'matte',
		surfaceRole: 'flow',
		stroke: {
			color: '--path',
			width: defaults.cityCrossingStrokePx,
			opacity: defaults.cityCrossingStrokeOpacity
		}
	},
	lanes: {
		color: '--path-plan',
		finish: 'matte',
		surfaceRole: 'flow',
		flat: true,
		stroke: {
			color: '--path',
			width: defaults.cityLaneStrokePx,
			opacity: defaults.cityLaneStrokeOpacity
		}
	},
	parcels: {
		color: '--ink-2',
		finish: 'matte',
		stroke: {
			color: '--ink-2',
			width: defaults.cityParcelStrokePx,
			opacity: defaults.cityParcelStrokeOpacity
		}
	},
	'merged-units': {
		color: '--public-ground',
		finish: 'matte',
		flat: true
	}
} as const satisfies SurfaceAssignment);

/** Neutral drawings of stock out of focus: a pale see-through veil and pencil paper, both with
 * graphite lines. Widths and opacities are set per display level by the projection. */
export const stockSurfaces = Object.freeze({
	veil: { color: '--stock-veil', finish: 'matte', stroke: '--stock-line' },
	pencil: { color: '--stock-pencil', finish: 'matte', stroke: '--stock-line' }
} as const);

/** Sequential palette from zero to a finite positive upper tick in the caller's units. */
export function heightRamp(height: number, maximumHeight: number) {
	if (!Number.isFinite(maximumHeight) || maximumHeight <= 0)
		throw new RangeError('Expected a finite positive height ramp range');
	const share = Math.min(1, Math.max(0, height / maximumHeight));
	const breakPoint = defaults.cityHeightRampKnee;
	const low = share <= breakPoint;
	return {
		color: low ? '--height-low' : '--height-mid',
		colorMix: {
			token: low ? '--height-mid' : '--height-high',
			amount: low ? share / breakPoint : (share - breakPoint) / (1 - breakPoint)
		},
		opacity: '--alpha-opaque',
		preserveColor: true,
		line: '--height-line'
	} as const;
}

/** Returns the stock assignment with one flow color on the wall. */
export function accent(color: FlowColor): SurfaceAssignment {
	return Object.freeze({ ...existing, wall: Object.freeze({ ...existing.wall, color }) });
}

/** Resolves a fresh list in part order, retaining frozen shape references and leaving inputs
 * untouched. Throws RangeError naming a missing or extra slot. No palette is applied implicitly.
 */
export function resolveSurfaces(
	object: PlaceableObject,
	assignment: SurfaceAssignment
): Drawable[] {
	const declared = new Set(object.slots);
	for (const slot of Object.getOwnPropertyNames(assignment)) {
		if (!declared.has(slot)) throw new RangeError(`Unknown surface slot "${slot}"`);
	}
	const surfaces = new Map<string, Surface>();
	for (const slot of declared) {
		const surface = Object.hasOwn(assignment, slot) ? assignment[slot] : undefined;
		if (!surface) throw new RangeError(`Missing surface for slot "${slot}"`);
		surfaces.set(slot, surface);
	}
	return object.parts.map(({ id, slot, shape }) => {
		return { id, shape, ...required(surfaces.get(slot), `surface for slot "${slot}"`) };
	});
}

/** Checks assigned colors against the supplied token names without modifying either input.
 * Throws RangeError naming the first unknown token.
 */
export function validateTokens(assignment: SurfaceAssignment, tokenNames: readonly string[]): void {
	const known = new Set(tokenNames);
	for (const slot of Object.getOwnPropertyNames(assignment)) {
		const surface = assignment[slot];
		if (surface && !known.has(surface.color))
			throw new RangeError(`Unknown color token "${surface.color}" for slot "${slot}"`);
	}
}

/** The fitted camera width and scale, and the point the camera looks at in stage meters. */
export type Viewport = Readonly<{ width: number; metersPerPixel: number; center: Vec3 }>;
/** Calculates presentation properties over existing drawable geometry for a fitted viewport. */
export type Presentation = (viewport: Viewport) => readonly Drawable[];
