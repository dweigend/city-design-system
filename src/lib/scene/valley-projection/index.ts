/** Module: Projects terrain and water for a metric valley window. */
import { defaults } from '../../../config/valley-projection';
import { required } from '../../core/invariant';
import { PlaceableObject, type Shape } from '../../core/object';
import { createSedimentProfile, type Valley } from '../../domain/valley';
import { terrainGridProjection } from '../terrain-grid-projection';
import {
	landscape,
	resolveSurfaces,
	stratifiedLandscape,
	type SurfaceAssignment,
	type TerrainField
} from '../surface';
import {
	bindValley,
	reachFrame,
	reachTransform,
	windowFrame,
	windowTransform,
	type ReachFrame,
	type ValleyWindow
} from './frame';
import { terrainField, type RasterSamples } from './raster';
import { terrainMeshes } from './meshes';
import { createWaterProjector, mesh, waterSurface } from './water';
import { tributaryStrokes } from './tributaries';
import { time, type RecordTiming } from './timing';

/** Stages reported by the optional regional projection timer. */
export type { ValleyProjectionStage } from './timing';

/** Maximum triangle count including ground, water and the cut earth sides. */
export const { valleyTriangleBudget } = defaults;

const valleySurfaces = {
	ground: landscape.ground,
	earth: landscape.earth,
	water: landscape.water,
	'water-section': landscape['water-section']
};

const stripWidth = defaults.valleyStripWidthM;

const lowlandScale = defaults.valleyLowlandScale;
const tributaryWidthPx = defaults.valleyTributaryStrokePx;
const contourSteps = defaults.valleyContourStepsM;

function visualScale(relief: number) {
	return Math.min(
		lowlandScale,
		Math.round(
			defaults.valleyScaleStepsPerUnit *
				lowlandScale *
				Math.sqrt(defaults.valleyScaleReferenceReliefM / relief)
		) / defaults.valleyScaleStepsPerUnit
	);
}

function contourScale(relief: number) {
	return (
		contourSteps.find(
			(step) =>
				step * defaults.valleyContourFieldStride * defaults.valleyContourFieldLimit >= relief
		) ?? contourSteps[contourSteps.length - 1]
	);
}

/** Projects the river from the 8 km measurement window as a 4 km wide strip in the
 * frame of the reach chord. The second argument scales ground, water and skirt elevations
 * (14 for lowland, less as visible relief grows). The terrain uses finer samples near the river.
 * Dry ground is generalized for display: narrow terrace risers soften into slopes while water,
 * beds and the waterline keep their true heights and no dry ground sinks below the solved water.
 * Contours read the displayed heights; the relief range reports the true ones.
 * Returns a detached stage object, the measured reach in true XY meters, and a triangle count.
 * Throws RangeError for a non-positive or non-finite height scale or an over-budget mesh.
 */
export function projectValley(valley: Valley, heightScale?: number, onTiming?: RecordTiming) {
	const frame = time(onTiming, 'reachFrame', () => reachFrame(valley, stripWidth));
	return project(valley, frame, stripWidth, heightScale, { regional: true, onTiming });
}

/** Creates a regional projector for repeated runoff updates from one prepared catchment, with the
 * same display generalization as projectValley.
 * Keeps the latest private raster and lake snapshots. Returned fields and meshes are detached. */
export function createValleyProjector() {
	let prepared:
		| {
				centerline: Valley['course']['xy'];
				transform: ReturnType<typeof reachTransform>;
				raster: { samples?: RasterSamples };
				projectWater: typeof waterSurface;
		  }
		| undefined;
	return (valley: Valley, heightScale?: number, onTiming?: RecordTiming) => {
		const { frame, raster, projectWater } = time(onTiming, 'reachFrame', () => {
			if (prepared?.centerline !== valley.course.xy) {
				prepared = {
					centerline: valley.course.xy,
					transform: reachTransform(valley.course.xy, stripWidth),
					raster: {},
					projectWater: createWaterProjector()
				};
			}
			return { ...prepared, frame: bindValley(valley, prepared.transform) };
		});
		return project(valley, frame, stripWidth, heightScale, {
			regional: true,
			onTiming,
			raster,
			projectWater
		});
	};
}

/** Projects a metric window of the same valley, with local X along its bearing and Z
 * exaggerated by the supplied positive height scale. Returns world XY to local XY
 * conversion for overlays, plan and tributary draping adapters, drawables, and a triangle count.
 * Enable stratified to expose the four seeded sediment bands. Cut depth is measured in true
 * meters below the lowest point. Invalid windows, scales or cut depths throw. */
export function projectValleyWindow(
	valley: Valley,
	window: ValleyWindow,
	heightScale: number,
	{
		stratified = false,
		cutDepthM = defaults.valleySkirtDepthM
	}: Readonly<{
		stratified?: boolean;
		cutDepthM?: number;
	}> = {}
) {
	validateWindow(window);
	const frame = windowFrame(valley, window);
	if (!Number.isFinite(cutDepthM) || cutDepthM <= 0)
		throw new RangeError('Expected a finite positive cut depth');
	const result = project(valley, frame, window.width, heightScale, { stratified, cutDepthM });
	const ground = required(
		result.object.parts.find(({ slot }) => slot === 'ground'),
		'valley ground'
	).shape;
	if (ground.kind !== 'mesh') throw new Error('Expected a valley ground mesh');
	return Object.freeze({
		...result,
		footprint: result.object.footprint,
		toLocal: frame.toLocal,
		traceTributaries: (ground: Extract<Shape, { kind: 'mesh' }>) =>
			traceTributaries(valley, frame, window.width, heightScale, ground),
		projectPlan: terrainGridProjection(ground, frame.toLocal, result.object.footprint)
	});
}

/** Projects an uncarved height sampler in a finite metric window without solving water.
 * Returns detached contours, ground and cut sides with the supplied positive Z scale. */
export function projectValleyRelief(
	heightAt: (x: number, y: number) => number,
	window: ValleyWindow,
	scale: number
) {
	validateWindow(window);
	const transform = windowTransform(window, []);
	const frame = {
		...transform,
		sample(x: number, y: number) {
			return { height: heightAt(...transform.toWorld(x, y)), water: -Infinity, bank: Infinity };
		}
	};
	const { field, lowestM, highestM } = terrainField(undefined, frame, window.width);
	prepareElevations(field, highestM - lowestM, scale);
	const water = {
		surface: mesh(),
		polygons: [],
		area: /* Exact arithmetic: dry surface area. */ 0,
		lakeArea: /* Exact arithmetic: dry lake area. */ 0
	};
	const parts = terrainMeshes(frame, scale, field, water, valleyTriangleBudget);
	const object = PlaceableObject.create({
		id: 'relief',
		slots: Object.keys(valleySurfaces),
		parts,
		footprint: { width: window.length, depth: window.width },
		anchors: []
	});
	return valleyDrawables(object, valleySurfaces, scale, field);
}

function validateWindow(window: ValleyWindow) {
	if (
		![...window.origin, window.bearing, window.length, window.width].every(Number.isFinite) ||
		window.length <= 0 ||
		window.width <= 0
	)
		throw new RangeError('Expected a finite valley window with positive extents');
}

function traceTributaries(
	valley: Valley,
	frame: ReachFrame,
	width: number,
	heightScale: number,
	ground: Extract<Shape, { kind: 'mesh' }>
) {
	const strokeSegments = tributaryStrokes(valley.reaches, frame, width, heightScale, ground);
	return strokeSegments.length
		? {
				strokeSegments: Object.freeze(strokeSegments),
				stroke: {
					color: landscape.water.color,
					width: tributaryWidthPx,
					opacity: defaults.valleyTributaryStrokeOpacity
				}
			}
		: undefined;
}

function prepareElevations(field: TerrainField, relief: number, scale?: number) {
	const autoHeightScale = visualScale(relief);
	const heightScale = scale ?? autoHeightScale;
	if (!Number.isFinite(heightScale) || heightScale <= 0)
		throw new RangeError('Height scale must be finite and positive');
	const contourStep = contourScale(relief);
	for (
		let i = 0;
		i < field.samples.length;
		i += /* Exact arithmetic: four channels per terrain texel. */ 4
	)
		field.samples[i] /= contourStep;
	return { autoHeightScale, heightScale, contourStep };
}

/** The frame with dry ground heights offset by the displayed relief generalization, never
 * below the solved water level. Wet samples keep their exact bed. */
function generalizedFrame(frame: ReachFrame, offsetAt: (x: number, y: number) => number) {
	return {
		...frame,
		sample(x: number, y: number) {
			const sample = frame.sample(x, y);
			if (sample.bank <= 0) return sample;
			const floor = Math.min(sample.height, sample.water);
			return { ...sample, height: Math.max(floor, sample.height + offsetAt(x, y)) };
		}
	};
}

function project(
	valley: Valley,
	frame: ReachFrame,
	width: number,
	scale?: number,
	{
		regional = false,
		stratified = regional,
		cutDepthM,
		onTiming,
		raster,
		projectWater = waterSurface
	}: {
		regional?: boolean;
		stratified?: boolean;
		cutDepthM?: number;
		onTiming?: RecordTiming;
		raster?: { samples?: RasterSamples };
		projectWater?: typeof waterSurface;
	} = {}
) {
	const { field, lowestM, highestM, offsetAt } = time(onTiming, 'terrainField', () =>
		terrainField(valley, frame, width, raster, regional)
	);
	const ground = offsetAt ? generalizedFrame(frame, offsetAt) : frame;
	const { autoHeightScale, heightScale, contourStep } = prepareElevations(
		field,
		highestM - lowestM,
		scale
	);
	const water = time(onTiming, 'waterUnion', () => projectWater(valley, frame, width, heightScale));
	const sediments = stratified ? createSedimentProfile(valley.seed) : undefined;
	const parts = terrainMeshes(
		ground,
		heightScale,
		field,
		water,
		valleyTriangleBudget,
		onTiming,
		sediments,
		cutDepthM
	);
	const surfaces = stratified ? stratifiedLandscape : valleySurfaces;
	const traces = regional
		? time(onTiming, 'tributaryStrokes', () =>
				traceTributaries(valley, frame, width, heightScale, parts[0].shape)
			)
		: undefined;
	const triangleCount = parts.reduce((sum, { shape }) => sum + shape.indices.length / 3, 0);
	if (triangleCount > valleyTriangleBudget)
		throw new RangeError('Valley exceeds the triangle budget');
	const object = time(onTiming, 'PlaceableObject.create', () =>
		PlaceableObject.create({
			id: `valley-${valley.seed}`,
			slots: Object.keys(surfaces),
			parts,
			footprint: { width: frame.length, depth: width },
			anchors: []
		})
	);
	return Object.freeze({
		object,
		reach: frame.xy,
		heightScale,
		autoHeightScale,
		contourStep,
		triangleCount,
		reliefRange: Object.freeze({ lowestM, highestM }),
		waterArea: Object.freeze({ totalM2: water.area, lakeM2: water.lakeArea }),
		drawables: Object.freeze(valleyDrawables(object, surfaces, heightScale, field, traces))
	});
}
function valleyDrawables(
	object: ReturnType<typeof PlaceableObject.create>,
	surfaces: SurfaceAssignment,
	heightScale: number,
	field: TerrainField,
	traces?: ReturnType<typeof traceTributaries>
) {
	return resolveSurfaces(object, surfaces).map((part) =>
		Object.freeze({
			...part,
			heightScale,
			terrainField: part.finish === 'terrain' ? field : undefined,
			boundaryStroke: part.flat === true && part.id !== 'river',
			...(part.id === 'river' ? traces : undefined)
		})
	);
}

/** Projects directed arrows on the bed of a solved local drainage grid. */
export { projectDrainageGrid } from './drainage';

/** Projects the trunk channel aligned to the horizontal axis of the valley plan. */
export { projectMeander } from './meander';

export {
	/** Reads true-height relief and planimetric water coverage for the displayed window. */
	readValleyKpis,
	/** Reports true-meter and planimetric readings for the displayed river window. */
	readValleyReadings
} from './readings';
