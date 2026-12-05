import { ClipType } from 'clipper2-ts';
import {
	bounds,
	displacement,
	dotProduct,
	measurePointSegmentDistance,
	type Vec2
} from '../../../../../../lib/core/geometry';
import { hull, insidePolygon } from '../NEST2/ground';
import { faceAxis } from '../NEST2/insert';
import {
	boundsGap,
	edges,
	meshSurface,
	piecePoints,
	pieceSection,
	ringGap,
	junctionGap,
	surfaceGap
} from './check-geometry';
import { generateNest, nest3Seeds, type GeneratedNest } from './generate';
import { frameOf, regions, toPath } from './planar';

type SilhouetteRatios = { widthToHeight: number; depthToHeight: number; widthToDepth: number };

export const CHECK_THRESHOLDS: Readonly<{
	minProtrusionM: number;
	openingEdgeMarginM: number;
	minOpeningGapM: number;
	supportToleranceM: number;
	unframedClipToleranceM: number;
	geometryEpsilonM: number;
	areaEpsilonM2: number;
	groundElevationM: number;
	spanningShellSpanRatio: number;
	spanningOverhangRatio: number;
	diversityStdTargets: Readonly<SilhouetteRatios & { piercingCount: number }>;
	fitnessDecimals: number;
}> = {
	minProtrusionM: 0.45,
	openingEdgeMarginM: 0.3,
	minOpeningGapM: 0.35,
	supportToleranceM: 0.06,
	unframedClipToleranceM: 0.04,
	geometryEpsilonM: 1e-5,
	areaEpsilonM2: 1e-6,
	groundElevationM: 0,
	spanningShellSpanRatio: 0.8,
	spanningOverhangRatio: 0.22,
	diversityStdTargets: {
		widthToHeight: 0.35,
		depthToHeight: 0.35,
		widthToDepth: 0.25,
		piercingCount: 1.5
	},
	fitnessDecimals: 4
};

const T = CHECK_THRESHOLDS;
const mean = (values: readonly number[]) =>
	values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const minimum = (values: readonly number[]) => (values.length ? Math.min(...values) : null);
const shoelace = (ring: ReturnType<typeof regions>[number]['contour']) =>
	Math.abs(edges(ring).reduce((area, [a, b]) => area + a.x * b.y - a.y * b.x, 0)) / 2;
const area = (parts: ReturnType<typeof regions>) =>
	parts.reduce(
		(total, { contour, holes }) =>
			total + shoelace(contour) - holes.reduce((a, h) => a + shoelace(h), 0),
		0
	);
const regionPoints = (parts: ReturnType<typeof regions>): Vec2[] =>
	parts.flatMap(({ contour }) => contour.map(({ x, y }): Vec2 => [x, y]));

function readPanels(nest: GeneratedNest) {
	return nest.shell.panels.map(({ plate, openings, drawables }) => {
		const frame = frameOf(plate);
		const outline = plate.outline.map(frame.to2);
		return { plate, frame, outline, openings, drawables };
	});
}

type Panel = ReturnType<typeof readPanels>[number];

function checkOpenings(nest: GeneratedNest, panels: readonly Panel[]) {
	const { wallThicknessM: thickness } = nest.params;
	const junctions = [
		...nest.shell.junctions,
		...nest.structure.volumes.flatMap(({ rampJunction }) => (rampJunction ? [rampJunction] : []))
	];
	const openings = panels.flatMap((panel) =>
		panel.openings.map(({ volumeId, frames }) => {
			const id = `${panel.plate.id}/${volumeId}`;
			const toWorld = (ring: readonly Vec2[]) =>
				ring.map(([x, y]) => panel.frame.to3(x, y, thickness));
			const outside = regions(frames.map(toPath), [toPath(panel.outline)], ClipType.Difference);
			const rings = frames.map(toWorld);
			const outline = toWorld(panel.outline);
			const marginM = Math.min(
				...rings.map((ring) => ringGap(ring, outline)),
				...rings.flatMap((ring) => junctions.map((junction) => junctionGap(junction, ring)))
			);
			const outsideDepth = Math.max(
				0,
				...regionPoints(outside)
					.filter((point) => !insidePolygon(point, panel.outline))
					.map((point) =>
						Math.min(
							...edges(panel.outline).map(([a, b]) => measurePointSegmentDistance(point, a, b))
						)
					)
			);
			return {
				id,
				panel,
				frames,
				rings,
				marginM: area(outside) > T.areaEpsilonM2 ? -outsideDepth : marginM
			};
		})
	);

	const spacing = openings.flatMap((a, index) =>
		openings.slice(index + 1).flatMap((b) => {
			const samePanel = a.panel === b.panel;
			if (!samePanel && ringGap(a.panel.plate.outline, b.panel.plate.outline) > T.geometryEpsilonM)
				return [];
			const overlap =
				samePanel &&
				area(regions(a.frames.map(toPath), b.frames.map(toPath), ClipType.Intersection)) >
					T.areaEpsilonM2;
			const gapM = overlap
				? 0
				: Math.min(...a.rings.flatMap((ring) => b.rings.map((other) => ringGap(ring, other))));
			return [{ ids: [a.id, b.id], gapM }];
		})
	);
	return {
		edgeMargins: openings.map(({ id, marginM }) => ({ id, marginM })),
		spacing
	};
}

function checkVolumes(nest: GeneratedNest, panels: readonly Panel[]) {
	const protrusions = [];
	const clips = [];
	const { wallThicknessM: thickness } = nest.params;
	for (const { spec, pierce } of nest.placed) {
		const pieces = nest.structure.volumes.find(({ id }) => id === spec.id)?.pieces ?? [];
		const [axis, sign] = faceAxis(spec.face);
		const tip = Math.max(...pieces.flatMap(piecePoints).map((p) => p[axis] * sign));
		const crossedWalls: number[] = [];
		for (const panel of panels) {
			const { plate, frame, outline, openings } = panel;
			const footprint = [toPath(outline)];
			const ownCuts = pierce
				? openings.filter(({ volumeId }) => volumeId === spec.id).flatMap(({ cuts }) => cuts)
				: [];
			const directionDot = frame.n[axis] * sign;
			const farthestWall = Math.max(
				...outline.map(([x, y]) => frame.to3(x, y, thickness)[axis] * sign)
			);
			const unframedSections = [];
			for (const piece of pieces) {
				const vertices = piecePoints(piece);
				const depths = vertices.map((p) => dotProduct(displacement(frame.o, p), frame.n));
				if (pierce && directionDot > T.geometryEpsilonM) {
					const inner = pieceSection(plate, piece, 0);
					const crossing = regionPoints(regions([toPath(inner)], footprint, ClipType.Intersection));
					for (const [x, y] of crossing) {
						const entry = frame.to3(x, y, 0)[axis] * sign;
						crossedWalls.push(Math.min(farthestWall, entry + thickness / directionDot));
					}
				}
				// Project the part of this convex solid inside the tested wall slab. Its
				// projection is the union of the two section rings and any intervening vertices.
				const near = T.unframedClipToleranceM;
				const far = Math.max(thickness, near);
				if (Math.max(...depths) <= near || Math.min(...depths) > far) continue;
				const swept = hull([
					...pieceSection(plate, piece, near),
					...pieceSection(plate, piece, far),
					...vertices.filter((_, i) => depths[i] >= near && depths[i] <= far).map(frame.to2)
				]);
				if (swept.length >= 3) unframedSections.push(toPath(swept));
			}
			const wall = regions(footprint, ownCuts.map(toPath), ClipType.Difference);
			const uncovered = wall.reduce(
				(total, { contour, holes }) =>
					total + area(regions(unframedSections, [contour, ...holes], ClipType.Intersection)),
				0
			);
			if (uncovered > T.areaEpsilonM2)
				clips.push({ id: spec.id, panel: plate.id, unframedAreaM2: uncovered });
		}
		if (pierce)
			protrusions.push({
				id: spec.id,
				protrusionM: crossedWalls.length ? tip - Math.max(...crossedWalls) : null
			});
	}
	return { protrusions, clips };
}

function checkLoadPaths(nest: GeneratedNest, panels: readonly Panel[]) {
	const bodies = [
		...nest.structure.hosts,
		...nest.structure.volumes,
		...panels.map(({ plate, drawables }) => ({ id: plate.id, drawables })),
		...nest.shell.supports.map((drawable) => ({ id: drawable.id, drawables: [drawable] }))
	].map(({ id, drawables }) => {
		const surface = meshSurface(drawables);
		return { id, surface, bounds: bounds(surface.flatMap(({ face }) => face.points)) };
	});
	// Each reachable body's best path minimizes its largest joint gap to ground.
	const jointGaps = bodies.map((a, i) =>
		bodies.map((b, j) => {
			if (i >= j || !a.bounds || !b.bounds || boundsGap(a.bounds, b.bounds) > T.supportToleranceM)
				return Infinity;
			return surfaceGap(a.surface, b.surface, T.supportToleranceM);
		})
	);
	const reachable = bodies.map(({ bounds: box }) =>
		box ? Math.max(0, box.min[2] - T.groundElevationM, T.groundElevationM - box.max[2]) : Infinity
	);
	const visited = new Set<number>();
	for (let i = 0; i < bodies.length; i++) {
		const next = reachable.reduce(
			(best, gap, index) =>
				!visited.has(index) && (best < 0 || gap < reachable[best]) ? index : best,
			-1
		);
		if (next < 0 || reachable[next] > T.supportToleranceM) break;
		visited.add(next);
		for (let j = 0; j < bodies.length; j++) {
			const gap = jointGaps[Math.min(next, j)][Math.max(next, j)];
			reachable[j] = Math.min(reachable[j], Math.max(reachable[next], gap));
		}
	}
	return {
		unsupported: bodies.flatMap(({ id }, index) => (visited.has(index) ? [] : [id])),
		maxSupportedJointGapM: Math.max(0, ...[...visited].map((index) => reachable[index]))
	};
}

function measureForm(
	nest: GeneratedNest,
	panels: readonly Panel[],
	protrusions: ReturnType<typeof checkVolumes>['protrusions']
) {
	const span = (box: NonNullable<ReturnType<typeof bounds>>, axis: number) =>
		box.max[axis] - box.min[axis];
	const main = nest.core.hosts.find(({ id }) => id === 'main') ?? nest.core.hosts[0];
	const [x0, x1, y0, y1, z0, z1] = main.box;
	const coreEdge = Math.max(x1 - x0, y1 - y0, z1 - z0);
	const shellPoints = panels.flatMap(({ plate, frame, outline }) => [
		...plate.outline,
		...outline.map(([x, y]) => frame.to3(x, y, nest.params.wallThicknessM))
	]);
	const shellBounds = bounds(shellPoints)!;
	const volumes = nest.structure.volumes.flatMap(({ id, pieces }) => {
		const points = pieces.flatMap(piecePoints);
		const box = bounds(points);
		const spec = nest.placed.find((placed) => placed.spec.id === id)?.spec;
		return box && spec ? [{ points, box, spec }] : [];
	});
	const ratios = volumes.map(({ box, spec }) => {
		const [axis] = faceAxis(spec.face);
		return Math.max(...box.min.map((_, i) => (i === axis ? 0 : span(box, i)))) / coreEdge;
	});
	const hasSpanningElement = volumes.some(({ box, spec }) => {
		if (spec.kind !== 'chute' && spec.role !== 'roof' && spec.role !== 'cantilever') return false;
		const projection = protrusions.find(({ id }) => id === spec.id)?.protrusionM ?? 0;
		return (
			projection >= T.spanningOverhangRatio * coreEdge ||
			[0, 1].some((axis) => span(box, axis) >= T.spanningShellSpanRatio * span(shellBounds, axis))
		);
	});
	const silhouette = bounds([
		...shellPoints,
		...volumes.flatMap(({ points }) => points),
		...nest.core.hosts.flatMap(({ box }) => piecePoints(box)),
		...meshSurface(nest.shell.frame).flatMap(({ face }) => face.points)
	])!;
	const [width, depth, height] = silhouette.min.map((_, axis) => span(silhouette, axis));
	const convex = hull(nest.shell.polygon);
	const reentrantDepthM = Math.max(
		0,
		...nest.shell.polygon.map((point) =>
			Math.min(...edges(convex).map(([a, b]) => measurePointSegmentDistance(point, a, b)))
		)
	);
	return {
		volumeToCoreRatio: { mean: mean(ratios), max: Math.max(0, ...ratios) },
		reentrantDepthM,
		reentrantDepthRatio: reentrantDepthM / coreEdge,
		hasSpanningElement,
		silhouetteRatios: {
			widthToHeight: width / height,
			depthToHeight: depth / height,
			widthToDepth: width / depth
		},
		piercingCount: nest.placed.filter(({ pierce }) => pierce).length,
		volumeCount: nest.placed.length
	};
}

export function checkNest(nest: GeneratedNest) {
	const panels = readPanels(nest);
	const { edgeMargins, spacing } = checkOpenings(nest, panels);
	const { protrusions, clips } = checkVolumes(nest, panels);
	const loadPath = checkLoadPaths(nest, panels);
	const margins = {
		protrusionM: minimum(
			protrusions.flatMap(({ protrusionM }) => (protrusionM === null ? [] : [protrusionM]))
		),
		openingEdgeMarginM: minimum(edgeMargins.map(({ marginM }) => marginM)),
		openingGapM: minimum(spacing.map(({ gapM }) => gapM)),
		maxSupportedJointGapM: loadPath.maxSupportedJointGapM,
		maxUnframedAreaM2: Math.max(0, ...clips.map(({ unframedAreaM2 }) => unframedAreaM2))
	};
	const failures = [
		...protrusions.flatMap(({ id, protrusionM }) =>
			protrusionM === null || protrusionM < T.minProtrusionM ? [`protrusion: ${id}`] : []
		),
		...edgeMargins.flatMap(({ id, marginM }) =>
			marginM < T.openingEdgeMarginM ? [`openingEdgeMargin: ${id}`] : []
		),
		...spacing.flatMap(({ ids, gapM }) =>
			gapM < T.minOpeningGapM ? [`openingSpacing: ${ids.join(' / ')}`] : []
		),
		...loadPath.unsupported.map((id) => `loadPath: ${id}`),
		...clips.map(({ id, panel }) => `noUnframedClip: ${id} / ${panel}`)
	];
	return {
		pass: failures.length === 0,
		failures,
		margins,
		details: { protrusions, edgeMargins, spacing, loadPath, clips },
		...measureForm(nest, panels, protrusions)
	};
}

export function checkNestSeeds() {
	const seeds = nest3Seeds.map((seed) => ({ seed, ...checkNest(generateNest(seed)) }));
	const coherentCount = seeds.filter(({ pass }) => pass).length;
	const coherentRate = coherentCount / seeds.length;
	const diversityInputs = seeds.map(({ silhouetteRatios, piercingCount }) => ({
		...silhouetteRatios,
		piercingCount
	}));
	const diversityScore = mean(
		(Object.keys(T.diversityStdTargets) as (keyof typeof T.diversityStdTargets)[]).map((key) => {
			const values = diversityInputs.map((input) => input[key]);
			const average = mean(values);
			const std = Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
			return Math.min(1, std / T.diversityStdTargets[key]);
		})
	);
	return {
		thresholds: T,
		seeds,
		coherentCount,
		coherentRate,
		diversityScore,
		meanVolumeToCoreRatio: mean(seeds.map(({ volumeToCoreRatio }) => volumeToCoreRatio.mean)),
		meanReentrantDepthM: mean(seeds.map(({ reentrantDepthM }) => reentrantDepthM)),
		spanningCount: seeds.filter(({ hasSpanningElement }) => hasSpanningElement).length,
		fitness: Number((coherentRate + diversityScore).toFixed(T.fitnessDecimals))
	};
}
