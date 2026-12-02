/** Module: Projects terrain and water for a metric valley window. */
import { defaults } from '../../../config/valley-projection';
import { required } from '../../core/invariant';
import { PlaceableObject, type Shape } from '../../core/object';
import type { Valley } from '../../domain/valley';
import { terrainGridProjection } from '../terrain-grid-projection';
import { landscape, resolveSurfaces } from '../surface';
import {
	bindValley,
	reachFrame,
	reachTransform,
	windowFrame,
	type ReachFrame,
	type ValleyWindow
} from './frame';
import { terrainField, type RasterSamples } from './raster';
import { terrainMeshes } from './meshes';
import { createWaterProjector, waterSurface } from './water';
import { tributaryStrokes } from './tributaries';
import { time, type RecordTiming } from './timing';

const stratifiedLandscape = {
	ground: landscape.ground,
	earth: { color: '--sediment-bedrock', finish: 'matte' },
	limestone: { color: '--sediment-limestone', finish: 'matte' },
	sandstone: { color: '--sediment-sandstone', finish: 'matte' },
	humus: { color: '--sediment-humus', finish: 'matte' },
	water: landscape.water,
	'water-section': landscape['water-section']
} as const;

/** Stages reported by the optional regional projection timer. */
export type { ValleyProjectionStage } from './timing';

/** Maximum triangle count including ground, water and the cut earth sides. */
export const { valleyTriangleBudget } = defaults;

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
 * (14 for lowland, less as visible relief grows). The terrain uses finer samples near the river and contours read true heights.
 * Returns a detached stage object, the measured reach in true XY meters, and a triangle count.
 * Throws RangeError for a non-positive or non-finite height scale or an over-budget mesh.
 */
export function projectValley(valley: Valley, heightScale?: number, onTiming?: RecordTiming) {
	const frame = time(onTiming, 'reachFrame', () => reachFrame(valley, stripWidth));
	return project(valley, frame, stripWidth, heightScale, { regional: true, onTiming });
}

/** Creates a regional projector for repeated runoff updates from one prepared catchment.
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

/** Reads true-height relief and planimetric water coverage for the displayed window.
 * Lake area is in square meters. This uses the existing raster extrema and clipped water faces. */
export function readValleyKpis(
	projection: Pick<ReturnType<typeof projectValley>, 'reliefRange' | 'waterArea' | 'object'>
) {
	const {
		reliefRange,
		waterArea,
		object: { footprint }
	} = projection;
	return {
		...reliefRange,
		reliefM: reliefRange.highestM - reliefRange.lowestM,
		waterShare: waterArea.totalM2 / (footprint.width * footprint.depth),
		lakeArea: waterArea.lakeM2
	};
}

/** Projects a metric window of the same valley, with local X along its bearing and Z
 * exaggerated by the supplied positive height scale. Returns world XY to local XY
 * conversion for overlays, plan and tributary draping adapters, drawables, and a triangle count. */
export function projectValleyWindow(valley: Valley, window: ValleyWindow, heightScale: number) {
	if (
		![...window.origin, window.bearing, window.length, window.width].every(Number.isFinite) ||
		window.length <= 0 ||
		window.width <= 0
	)
		throw new RangeError('Expected a finite valley window with positive extents');
	const frame = windowFrame(valley, window);
	const result = project(valley, frame, window.width, heightScale);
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

function project(
	valley: Valley,
	frame: ReachFrame,
	width: number,
	scale?: number,
	{
		regional = false,
		onTiming,
		raster,
		projectWater = waterSurface
	}: {
		regional?: boolean;
		onTiming?: RecordTiming;
		raster?: { samples?: RasterSamples };
		projectWater?: typeof waterSurface;
	} = {}
) {
	const { field, lowestM, highestM } = time(onTiming, 'terrainField', () =>
		terrainField(valley, frame, width, raster)
	);
	const relief = highestM - lowestM;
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
	const water = time(onTiming, 'waterUnion', () => projectWater(valley, frame, width, heightScale));
	const parts = terrainMeshes(
		frame,
		heightScale,
		field,
		water,
		valleyTriangleBudget,
		onTiming,
		regional ? valley.seed : undefined
	);
	const surfaces = regional ? stratifiedLandscape : landscape;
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
		drawables: Object.freeze(
			resolveSurfaces(object, surfaces).map((part) =>
				Object.freeze({
					...part,
					heightScale,
					terrainField: part.finish === 'terrain' ? field : undefined,
					boundaryStroke: part.flat === true && part.id !== 'river',
					...(part.id === 'river' ? traces : undefined)
				})
			)
		)
	});
}
