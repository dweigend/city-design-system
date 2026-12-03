import { defaults } from '../../../config/motion-projection';
import { squareSegment } from '../../core/mesh';
import type { FlowRun } from '../../domain/flow-run';
import type { Drawable } from '../surface';

/** The resting color of a run and the side of its square profile in meters. */
export type FlowRunLook = Readonly<{ color: `--${string}`; widthM?: number }>;

/** The drawable id of one segment of a run: `run/segment/index`. */
export function readFlowSegmentId(runId: string, index: number) {
	return `${runId}/segment/${index}`;
}

/**
 * Projects a run as one flat, unlined square-profile drawable per segment, in segment order,
 * centered on the run's centerline. The geometry is built once; a flow binding then varies only
 * color and vertical scale.
 */
export function projectFlowRun(run: FlowRun, look: FlowRunLook): Drawable[] {
	const width = look.widthM ?? defaults.flowSegmentWidthM;
	return run.segments.map(({ index, from, to }) => ({
		id: readFlowSegmentId(run.id, index),
		shape: squareSegment(from, to, width),
		color: look.color,
		finish: 'matte',
		flat: true,
		strokeSegments: []
	}));
}
