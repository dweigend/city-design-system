import { bounds, type Bounds3 } from '../../../lib/core/geometry';
import type { Part } from '../../../lib/core/object';
import type { Occupancy } from '../../../lib/domain/module-body';
import type { ViewFit } from '../../../lib/scene/stage';
import { defaults } from '../../../config/module-study';
import type { Site } from './study-site';

/** The occupied cells, down to the base of their foundations, plus a margin on every side but
 * the bottom: what the camera frames, so the house fills the stage instead of the whole plot or
 * its shadow (#221). Without bodies the stage fits all. */
export function readStudyFocus(
	site: Site,
	occupancy: Occupancy,
	foundations: readonly Part[] = []
): Bounds3 | undefined {
	const corners = [...occupancy.keys()].flatMap(
		(id) => site.space.cell(id)?.faces.flatMap(({ loop }) => loop) ?? []
	);
	const box = bounds(corners);
	if (!box) return undefined;
	const pad = defaults.focusMarginM;
	return {
		min: [box.min[0] - pad, box.min[1] - pad, Math.min(box.min[2], ...foundations.map(readBase))],
		max: [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad]
	};
}

const readBase = ({ shape }: Part) => (shape.kind === 'prism' ? shape.base : Infinity);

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
