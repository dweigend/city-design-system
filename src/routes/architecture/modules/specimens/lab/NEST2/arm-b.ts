import type { Drawable } from '../../../../../../lib/scene/surface';
import { subtractHoles } from '../NEST/th12-shapes';
import { nest2Defaults, type Nest2Params } from './config';
import { acrylicLook, createNest2Specimen, panelHoles } from './frame';
import { panelRectBox, type Panel, type PlacedVolume, type Rect, type ShellLayout } from './house';
import { emitWeldedSolid, solid } from './insert';

/** Arm B · Panel gaps: no booleans. Each panel rectangle is subdivided at the edges of the
 * openings into horizontal plates; plates stop at the opening (plus clearance), and a thin
 * joint between plates lets every plate read as a discrete slab. */
export const armBParams: Nest2Params & Readonly<{ jointM: number }> = {
	...nest2Defaults,
	shellOffsetM: 0.36,
	pierceRatio: 0.6,
	jointM: 0.025
};

function plates(panel: Panel, holes: readonly Rect[], layout: ShellLayout, jointM: number): Drawable[] {
	const j = jointM / 2;
	return panel.rects.flatMap((rect, ri) =>
		subtractHoles(rect, holes).flatMap(([u0, u1, v0, v1], k) => {
			const shrunk: Rect = [u0 + j, u1 - j, v0 + j, v1 - j];
			if (shrunk[1] - shrunk[0] < 0.02 || shrunk[3] - shrunk[2] < 0.02) return [];
			const piece = solid(`b-${panel.id}-${ri}-${k}`, acrylicLook, panelRectBox(panel, shrunk, layout.t));
			return emitWeldedSolid(piece);
		})
	);
}

function shellB(layout: ShellLayout, placed: readonly PlacedVolume[], p: Nest2Params): Drawable[] {
	return layout.panels.flatMap((panel) =>
		plates(panel, panelHoles(panel, placed, layout, p), layout, armBParams.jointM)
	);
}

export const nest2B = createNest2Specimen('nest2-b', 'NEST2 B: panel gaps', armBParams, shellB);
