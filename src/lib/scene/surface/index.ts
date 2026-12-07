/** Module: Assigns finishes and color tokens to placeable geometry. */
/** Surface finishes, the colour token and finish of a slot, drawable parts and their inputs. */
export type {
	/** One part’s id, geometry and surface. */
	Drawable,
	/** Surface treatment including pencil outlines and non-stacking ground shade. */
	Finish,
	/** One CSS color token and finish for a slot. */
	Surface,
	/** Explicit lookup of surfaces by slot name. */
	SurfaceAssignment,
	/** Semantic treatment in Drawing and Transparency, independent of the paint token. */
	SurfaceRole,
	/** South-first terrain samples. */
	TerrainField,
	/** Horizontal offsets in local meters, x and y per fill vertex and per explicit stroke endpoint. */
	Warp
} from './surfaces';
/** Stock, landscape, district, study, plan and stock-drawing assignments. */
export {
	/** Blueprint tones by district density, plus the ground shade surface. */
	districtSurfaces,
	/** Opacity token identifying clear glazing for the stage's paper treatments. */
	clearGlazingOpacity,
	/** The house's neutral stock assignment, with one explicit finish per slot. */
	existing,
	/** Paper ground and the pale step of the existing water color. */
	landscape,
	/** Surface assignments by overlay slot for the plan, water cells, crossings, and public ground. */
	planOverlaySurfaces,
	/** Fine pencil lines and small joints for the coarse carrier. */
	planningStudy,
	/** Pale veil and pencil paper treatments for stock outside focus. */
	stockSurfaces,
	/** Regional landscape with material bands on the cut faces. */
	stratifiedLandscape
} from './surfaces';
/** The default city height scale in meters and a ramp with a caller-selectable upper elevation. */
export {
	/** Default upper tick of the column height ramp in true meters. */
	/** Sequential palette from zero to a finite positive upper elevation in meters. */
	heightRamp
} from './surfaces';
/** Accents a wall, resolves an object's slots to drawables and validates colour tokens. */
export {
	/** Returns the stock assignment with one flow color on the wall. */
	accent,
	/** Resolves a fresh list in part order, retaining frozen shape references and leaving inputs untouched. */
	resolveSurfaces,
	/** Checks assigned colors against the supplied token names without modifying either input. */
	validateTokens
} from './surfaces';
/** Reads the highest model surface detail allowed by a horizontal view span in meters. */
export { readSurfaceDistanceLevel } from './surfaces';
/** The model palette by family, slot, tone and display, and the assignment boundary of clad
 * objects and of plain bodies in a model material. */
export {
	/** Warm neutrals, saturated matte colors, accents, and flat roof tone (MAT-11). */
	modelTones,
	/** Paints compatible cladding groups by family, tone, level and slot. */
	paintClad,
	/** The tone a tinted family takes by default, undefined for an untinted family. */
	readDefaultTone,
	/** Paints the grove's three role slots as quiet matte model materials. */
	projectGrove,
	/** Resolves a family slot surface and applies the selected tone for tinted families. */
	readMaterialSurface,
	/** Reads a plain body in the family finish and tone, with optional grain (MAT-7). */
	readModelSurface,
	/** Assigns the roof substrate, planted trays, and solar arrays their studio finishes. */
	roofSurfaces,
	/** Registered material family and optional tone for tinted families. */
	type ModelMaterial,
	/** One tone of the model palette. */
	type ModelTone
} from './palette';
/** Luminous flat glass for a model panel (MAT-14), with paper treatments in the stage. */
export { litAcrylicSurface } from './palette';

/** Counts submitted faces of the given drawables using the stage's extrusion rules. */
export { readDrawableTriangleCount } from './triangles';

/** Returns the indexed triangles of a mesh, prism or box using the stage's winding. */
export { shapeArrays } from './geometry';
/** Checks surface contact using their 3D bounds and the metric contact tolerance. */
export { readSurfaceContact } from './geometry';
/** Reads the convex outline of a repeatable point traversal without sorting its interior points. */
export { readConvexOutline } from './geometry';

export type {
	/** Horizontal framing in true meters and CSS pixels. */
	Viewport,
	/** Calculates the appearance of existing geometry for a fitted viewport. */
	Presentation
} from './surfaces';

export type {
	/** Shared display modes for the same geometry. */
	Display,
	/** Authored material colors or translucent gray bodies (COLOR-8). */
	MaterialDisplay
} from './display';
