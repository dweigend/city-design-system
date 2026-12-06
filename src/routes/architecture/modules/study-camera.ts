import { bounds, type Bounds3, type Vec3 } from '../../../lib/core/geometry';
import type { Part } from '../../../lib/core/object';
import type { BodyPatch, ModuleBody, Occupancy } from '../../../lib/domain/module-body';
import { projectFocus, type View, type ViewFit } from '../../../lib/scene/stage';
import { addressEnvelopeMaxElevationRad, defaults } from '../../../config/module-study';
import { readGroundSection } from './parts';
import type { BodyModelGeometry } from '../../../lib/world/architecture-graph';
import type { Site } from './study-site';

/** What the study draws around its bodies: the resolved bodies, the lattice cells offered for
 * growth and the foundations. */
export type StudyFocusGeometry = Readonly<{
	bodies: readonly ModuleBody[];
	growth: readonly (readonly BodyPatch[])[];
	foundations: readonly Part[];
}>;

/** The ground block the study draws: cut to the occupied bodies on a carrier site without the
 * guide, the whole parcels otherwise. */
export function readStudyGround(
	site: Site,
	geometry: Pick<StudyFocusGeometry, 'bodies' | 'foundations'>,
	guide = false
) {
	return readGroundSection({
		parcels: site.parcels,
		datumZ: site.lattice.datumZ,
		focusGround: site.kind === 'carrier' && !guide,
		foundations: geometry.foundations,
		bodies: geometry.bodies
	});
}

/** The address space above the drawn ground, from the datum to the top of its lattice: the
 * height the storey setting gives the house to grow into (GRID-8, #296). */
export function readAddressEnvelope(site: Site, ground: readonly Part[]): Bounds3 | undefined {
	const plan = bounds(ground.flatMap(readPrismCorners));
	if (!plan) return undefined;
	const top = site.lattice.nodes.reduce(
		(z, { position }) => Math.max(z, position[2]),
		site.lattice.datumZ
	);
	return {
		min: [plan.min[0], plan.min[1], site.lattice.datumZ],
		max: [plan.max[0], plan.max[1], top]
	};
}

function readOccupiedPoints(geometry: StudyFocusGeometry): Vec3[] {
	return [
		...geometry.bodies.flatMap(({ patches }) => patches.flatMap(({ inset }) => inset)),
		...geometry.growth.flatMap((patches) => patches.flatMap(({ inset }) => inset)),
		...geometry.foundations.flatMap(readPrismCorners)
	];
}

/** World vertices of the occupied model, growth cells and its ground section. */
export function readStudyFocusPoints(
	site: Site,
	geometry: StudyFocusGeometry,
	guide = false
): Vec3[] {
	return [
		...readOccupiedPoints(geometry),
		...readStudyGround(site, geometry, guide).flatMap(readPrismCorners)
	];
}

/** World vertices of a geometry study and its foundations. */
export function readBodyStudyFocusPoints(
	geometry: BodyModelGeometry,
	foundations: readonly Part[]
): Vec3[] {
	return [
		...geometry.faces.flatMap(({ outerM }) => outerM),
		...foundations.flatMap(readPrismCorners)
	];
}

/** Guide line endpoints as world positions. */
export function readSegmentPoints(segments: readonly number[]): Vec3[] {
	const stride = /* Exact arithmetic: XYZ components. */ 3;
	const points: Vec3[] = [];
	for (let i = 0; i < segments.length; i += stride)
		points.push([segments[i], segments[i + 1], segments[i + 2]]);
	return points;
}

/** Fits the drawn points in the current camera plane, including their world depth for clipping. */
export function readStudySubject(view: View, fit: ViewFit, points: readonly Vec3[]): ViewFit {
	return { ...fit, focus: bounds(points), subject: projectFocus(view, fit, points) };
}

/** The resolved bodies, the offered lattice cells and the ground block under them, down to its
 * lowest stratum, plus a margin on every side but the bottom: what the camera frames, so the
 * house fills the stage without cutting a roof, a lattice cell or the plinth (#221, #271).
 * With the grid guide the plinth spans the whole plot, as the projection draws it. With the
 * address outline the frame reaches the top of the address space, so the storey setting shows.
 * Without bodies the stage fits all. */
export function readStudyFocus(
	site: Site,
	geometry: StudyFocusGeometry,
	guide = false,
	envelope = false
): Bounds3 | undefined {
	if (!geometry.bodies.length) return undefined;
	const ground = readStudyGround(site, geometry, guide);
	const height = envelope ? readAddressEnvelope(site, ground) : undefined;
	const box = bounds([
		...readOccupiedPoints(geometry),
		...ground.flatMap(readPrismCorners),
		...(height ? [height.min, height.max] : [])
	]);
	if (!box) return undefined;
	const pad = defaults.focusMarginM;
	return {
		min: [box.min[0] - pad, box.min[1] - pad, box.min[2]],
		max: [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad]
	};
}

/** The occupied cells, down to the base of their foundations, plus the cell margin on every side
 * but the bottom: the massing frame the test-house specimens are composed in (#205, #221). */
export function readCellFocus(
	site: Site,
	occupancy: Occupancy,
	foundations: readonly Part[] = []
): Bounds3 | undefined {
	const corners = [...occupancy.keys()].flatMap(
		(id) => site.space.cell(id)?.faces.flatMap(({ loop }) => loop) ?? []
	);
	const box = bounds(corners);
	if (!box) return undefined;
	const pad = defaults.cellFocusMarginM;
	const base = Math.min(
		box.min[2],
		...foundations.map(({ shape }) => (shape.kind === 'prism' ? shape.base : Infinity))
	);
	return {
		min: [box.min[0] - pad, box.min[1] - pad, base],
		max: [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad]
	};
}

/** Base and top perimeter of a foundation or ground prism. */
export function readPrismCorners({ shape }: Part): Vec3[] {
	if (shape.kind !== 'prism') return [];
	return shape.polygon.flatMap(([x, y]): Vec3[] => [
		[x, y, shape.base],
		[x, y, shape.top]
	]);
}

/** Foreshortens a tall, mostly empty address outline while keeping all of its posts and cap in view. */
export function readAddressFitElevation(
	focus: Bounds3 | undefined,
	{ bodies }: StudyFocusGeometry,
	guide: boolean
): number {
	const normal = defaults.cameraElevationRad;
	if (!focus || guide) return normal;
	const built = bounds(bodies.flatMap(({ patches }) => patches.flatMap(({ inset }) => inset)));
	if (!built) return normal;
	const emptyHeight = focus.max[2] - defaults.focusMarginM - built.max[2];
	if (emptyHeight <= 0) return normal;
	const width = Math.max(built.max[0] - built.min[0], built.max[1] - built.min[1]);
	const cosine = width / emptyHeight;
	if (cosine >= Math.cos(normal)) return normal;
	return Math.min(addressEnvelopeMaxElevationRad, Math.acos(cosine));
}

/** The study camera: a fixed bearing and elevation, framing the focus when there is one (#221).
 * An unchanged focus object keeps the reader's orbit. */
export function readStudyFit(
	focus: Bounds3 | undefined,
	elevation: number = defaults.cameraElevationRad
): ViewFit {
	return {
		bearing: defaults.cameraBearingRad,
		elevation,
		fill: defaults.fitFill,
		...(focus && { focus })
	};
}
