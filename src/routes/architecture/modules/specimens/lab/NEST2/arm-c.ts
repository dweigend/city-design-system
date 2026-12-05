import type { Drawable } from '../../../../../../lib/scene/surface';
import { nest2Defaults, type Nest2Params } from './config';
import { acrylicLook, createNest2Specimen } from './frame';
import { panelRectBox, type PlacedVolume, type ShellLayout } from './house';
import {
	carveVolume,
	emitWeldedSolid,
	expandBox,
	faceAxis,
	hi,
	insert,
	lo,
	solid,
	withAxis,
	type Solid
} from './insert';

/** Arm C · Shell as host: the shell is just another body for the same `insert` operation. Each
 * wall is a solid; every selected volume is inserted through it in `pierce` mode, which carves
 * a clean opening through the wall thickness. The walls weld into one acrylic solid (no seams
 * at corners), and a notched collar — a short acrylic sleeve framing the volume — marks every
 * piercing on both sides of the wall. */
export const armCParams: Nest2Params &
	Readonly<{ collarM: number; collarInM: number; collarOutM: number }> = {
	...nest2Defaults,
	shellOffsetM: 0.25,
	pierceRatio: 0.6,
	collarM: 0.06,
	collarInM: 0.12,
	collarOutM: 0.22
};

const collarLook = {
	...acrylicLook,
	color: '--nest-acrylic-collar',
	opacity: '--alpha-nest-acrylic-collar',
	stroke: { color: '--nest-acrylic-cut', width: 1.8, opacity: 1, hidden: 0.5, recede: 0.2 }
} as const;

function shellC(layout: ShellLayout, placed: readonly PlacedVolume[], p: Nest2Params): Drawable[] {
	const walls: Solid[] = layout.panels.map((panel) =>
		solid(
			`c-${panel.id}`,
			acrylicLook,
			...panel.rects.map((rect) => panelRectBox(panel, rect, layout.t))
		)
	);
	const collars: Solid[] = [];
	for (const v of placed) {
		if (!v.pierce || !v.wall || !v.cutBox) continue;
		const index = layout.panels.findIndex((panel) => panel.id === v.wall!.id);
		const wall = v.wall;
		const [ax, s] = faceAxis(v.spec.face);
		const guest = solid(v.spec.id, acrylicLook, v.cutBox);
		const lead = s > 0 ? lo(v.cutBox, ax) : hi(v.cutBox, ax);
		const depth = Math.max(0, s * (wall.plane - lead));
		walls[index] = insert(guest, walls[index], depth, v.spec.face, {
			clearanceM: p.cutClearanceM,
			mode: 'pierce',
			planeM: wall.plane
		}).host;
		const hole = expandBox(v.cutBox, p.cutClearanceM);
		const sleeve = expandBox(hole, armCParams.collarM);
		const span = [wall.plane - s * armCParams.collarInM, wall.plane + s * (layout.t + armCParams.collarOutM)];
		const slab = withAxis(withAxis(sleeve, ax, Math.min(...span), Math.max(...span)), 2, Math.max(0, sleeve[4]), sleeve[5]);
		const ring = carveVolume(solid(`${v.spec.id}-collar`, collarLook, slab), hole);
		collars.push(ring);
	}
	const shell = solid('c-shell', acrylicLook, ...walls.flatMap((w) => w.boxes));
	return [...emitWeldedSolid(shell), ...collars.flatMap((c) => emitWeldedSolid(c))];
}

export const nest2C = createNest2Specimen('nest2-c', 'NEST2 C: shell as insert host', armCParams, shellC);
