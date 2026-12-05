import { booleanOpDWithPolyTree, ClipType, FillRule, PolyTreeD, type PolyPathD } from 'clipper2-ts';
import { ShapeUtils, Vector2 } from 'three/webgpu';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { nest2Defaults, type Nest2Params } from './config';
import { acrylicLook, createNest2Specimen, panelHoles, panelPoint } from './frame';
import type { Panel, PlacedVolume, Rect, ShellLayout } from './house';

/** Arm A · Boolean cut: every shell panel is the union of its rectangles minus the openings of
 * the volumes that pierce it (clipper2 difference), triangulated with holes and extruded to the
 * wall thickness. The cut faces of every opening carry a crisp darker rim. */
export const armAParams: Nest2Params = { ...nest2Defaults, shellOffsetM: 0.3, pierceRatio: 0.6 };

const rectPath = ([u0, u1, v0, v1]: Rect) => [
	{ x: u0, y: v0 },
	{ x: u1, y: v0 },
	{ x: u1, y: v1 },
	{ x: u0, y: v1 }
];

type Ring = Vector2[];

function regions(panel: Panel, holes: readonly Rect[]): { contour: Ring; holes: Ring[] }[] {
	const tree = new PolyTreeD();
	booleanOpDWithPolyTree(
		ClipType.Difference,
		panel.rects.map(rectPath),
		holes.map(rectPath),
		tree,
		FillRule.NonZero,
		4
	);
	const ring = (node: PolyPathD) => (node.poly ?? []).map(({ x, y }) => new Vector2(x, y));
	const out: { contour: Ring; holes: Ring[] }[] = [];
	const walk = (parent: PolyPathD) => {
		for (let i = 0; i < parent.count; i++) {
			const outer = parent.child(i);
			const kids = Array.from({ length: outer.count }, (_, j) => outer.child(j));
			out.push({ contour: ring(outer), holes: kids.map(ring) });
			for (const kid of kids) walk(kid);
		}
	};
	walk(tree);
	return out;
}

/** Extrudes a planar region with holes through the wall: two caps, a side band on every ring. */
function extrudeRegion(
	panel: Panel,
	t: number,
	contour: Ring,
	holes: Ring[],
	onCut: (u: number, v: number) => boolean
) {
	const w0 = panel.plane;
	const w1 = panel.plane + panel.sign * t;
	const rings = [contour, ...holes];
	const flat = rings.flat();
	const n = flat.length;
	const positions: number[] = [];
	for (const w of [w0, w1]) for (const { x, y } of flat) positions.push(...panelPoint(panel, x, y, w));
	const indices: number[] = [];
	for (const [a, b, c] of ShapeUtils.triangulateShape(contour, holes))
		indices.push(a, b, c, c + n, b + n, a + n);
	const edges: number[] = [];
	const cutEdges: number[] = [];
	let start = 0;
	rings.forEach((r, ri) => {
		for (let i = 0; i < r.length; i++) {
			const a = start + i;
			const b = start + ((i + 1) % r.length);
			indices.push(a, b, b + n, a, b + n, a + n);
			const pa = positions.slice(3 * a, 3 * a + 3);
			const pb = positions.slice(3 * b, 3 * b + 3);
			const qa = positions.slice(3 * (a + n), 3 * (a + n) + 3);
			const qb = positions.slice(3 * (b + n), 3 * (b + n) + 3);
			const [ra, rb] = [r[i], r[(i + 1) % r.length]];
			const cut = ri > 0 || onCut((ra.x + rb.x) / 2, (ra.y + rb.y) / 2);
			const target = cut ? cutEdges : edges;
			target.push(...pa, ...pb, ...qa, ...qb, ...pa, ...qa);
		}
		start += r.length;
	});
	return { positions, indices, edges, cutEdges };
}

function cutPanel(panel: Panel, holes: readonly Rect[], t: number, prefix: string): Drawable[] {
	const e = 1e-3;
	const onCut = (u: number, v: number) =>
		holes.some(
			([u0, u1, v0, v1]) =>
				u >= u0 - e &&
				u <= u1 + e &&
				v >= v0 - e &&
				v <= v1 + e &&
				(Math.abs(u - u0) < e || Math.abs(u - u1) < e || Math.abs(v - v0) < e || Math.abs(v - v1) < e)
		);
	return regions(panel, holes).flatMap(({ contour, holes: inner }, k): Drawable[] => {
		if (contour.length < 3) return [];
		const { positions, indices, edges, cutEdges } = extrudeRegion(panel, t, contour, inner, onCut);
		const shape = { kind: 'mesh', positions, indices } as const;
		const id = `${prefix}-${panel.id}-${k}`;
		const plate: Drawable = {
			id,
			shape,
			color: acrylicLook.color,
			finish: 'glass',
			opacity: acrylicLook.opacity,
			stroke: acrylicLook.stroke,
			strokeSegments: edges
		};
		if (!cutEdges.length) return [plate];
		return [
			plate,
			{
				id: `${id}-cut`,
				shape,
				color: '--nest-acrylic-cut',
				finish: 'line',
				strokeSegments: cutEdges,
				stroke: { color: '--nest-acrylic-cut', width: 2.2, opacity: 1, hidden: 0.5, recede: 0.2 }
			}
		];
	});
}

/** A hole that runs past a panel edge becomes a notch in the contour; its edges on the hole
 * boundary are still marked as cut. */
function shellA(layout: ShellLayout, placed: readonly PlacedVolume[], p: Nest2Params): Drawable[] {
	return layout.panels.flatMap((panel) =>
		cutPanel(panel, panelHoles(panel, placed, layout, p), layout.t, 'nest2-a')
	);
}

export const nest2A = createNest2Specimen('nest2-a', 'NEST2 A: boolean cut', armAParams, shellA);
