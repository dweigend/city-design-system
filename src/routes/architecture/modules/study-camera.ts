import { bounds, type Bounds3, type Vec3 } from '../../../lib/core/geometry';
import type { Part } from '../../../lib/core/object';
import type { BodyPatch, ModuleBody, Occupancy } from '../../../lib/domain/module-body';
import type { ViewFit } from '../../../lib/scene/stage';
import { defaults } from '../../../config/module-study';
import { readGroundSection } from './parts';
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
		...geometry.bodies.flatMap(({ patches }) => patches.flatMap(({ inset }) => inset)),
		...geometry.growth.flatMap((patches) => patches.flatMap(({ inset }) => inset)),
		...[...ground, ...geometry.foundations].flatMap(readPrismCorners),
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

function readPrismCorners({ shape }: Part): Vec3[] {
	if (shape.kind !== 'prism') return [];
	return shape.polygon.flatMap(([x, y]): Vec3[] => [
		[x, y, shape.base],
		[x, y, shape.top]
	]);
}

/** The study camera: a fixed bearing and elevation, framing the focus when there is one (#221).
 * An unchanged focus object keeps the reader's orbit. */
export function readStudyFit(focus: Bounds3 | undefined): ViewFit {
	return {
		bearing: defaults.cameraBearingRad,
		elevation: defaults.cameraElevationRad,
		fill: defaults.fitFill,
		...(focus && { focus })
	};
}
