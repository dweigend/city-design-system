import { expect, test } from 'bun:test';
import { uniform, vec3, float } from 'three/tsl';
import { MathNode } from 'three/webgpu';
import { houseExample } from '../../core/object';
import { createClad } from '../../domain/material';
import { portalExample } from '../../domain/structure';
import { projectStructure } from '../structure-projection';
import {
	accent,
	clearGlazingOpacity,
	litAcrylicSurface,
	paintClad,
	resolveSurfaces,
	type Drawable,
	type Surface
} from '../surface';
import { pencilFill } from './material';
import { withHeadlessStage } from './stage.test-fixture';
import { readStrokeOpacity, readSurfacePresentation } from './style';
import { drawingPalette } from './tone';

const hull = 0.3;
const body = {
	color: '--scheme-shell',
	finish: 'glass',
	surfaceRole: 'body',
	opacity: '--alpha-acrylic',
	preserveColor: true
} as const satisfies Surface;

test('lit acrylic keeps its studio glow in Model and takes the shared paper treatments', () => {
	expect(readSurfacePresentation('normal', hull)(litAcrylicSurface).tone).toBe('authored');
	expect(readSurfacePresentation('drawing', hull)(litAcrylicSurface).tone).toBe('drawing');
	expect(readSurfacePresentation('transparency', hull)(litAcrylicSurface)).toEqual({
		tone: 'hull',
		opacity: hull
	});
});

test('the Pencil ink mix depends on both authored hatch strength and the hull mode gate', () => {
	const clad = createClad(
		{ id: 'specimen', footprint: { width: 4, depth: 1 }, anchors: [] },
		[
			{
				role: 'panel',
				family: 'card',
				patch: {
					origin: [2, 0, 0],
					across: [-1, 0, 0],
					normal: [0, 1, 0],
					size: [4, 3],
					thickness: 0.1,
					budget: 600
				}
			}
		],
		{ level: 'pencil' }
	);
	const face = paintClad(clad, 'normal').find(({ id }) => id === 'panel/face');
	if (!face?.hatch) throw new Error('Expected the authored Pencil hatch');
	const hatch = uniform(face.hatch);
	const palette = drawingPalette();
	const fill = pencilFill(palette, vec3(1), vec3(0, 1, 0), vec3(0), float(0), float(1), hatch);
	if (!(fill instanceof MathNode) || !fill.cNode) throw new Error('Expected the ink mix');
	expect(fill.bNode).toBe(palette.ink);
	const weightNodes = new Set();
	fill.cNode.traverse((node) => weightNodes.add(node));
	for (const source of [hatch, palette.pencil, palette.hull])
		expect(weightNodes.has(source)).toBe(true);
});

test('ghost treatment gives even colored acrylic hulls the neutral veil and keeps accents solid', () => {
	const read = readSurfacePresentation('transparency', hull);
	expect(read(body)).toMatchObject({ tone: 'hull', opacity: hull });
	for (const surfaceRole of ['accent', 'diagnostic', 'flow'] as const) {
		expect(read({ color: '--model-blue', finish: 'matte', surfaceRole })).toMatchObject({
			tone: 'authored',
			opacity: 1
		});
	}
});

test('real structural members and bearings stay graphite and opaque in both modes', () => {
	const members = projectStructure(portalExample().graph);
	expect(members.some(({ id }) => id.startsWith('structure/beam/'))).toBe(true);
	expect(members.some(({ id }) => id.startsWith('structure/column/'))).toBe(true);
	expect(members.some(({ id }) => id.endsWith('-support'))).toBe(true);
	for (const member of members) {
		expect(member.surfaceRole).toBe('structure');
		for (const display of ['drawing', 'transparency'] as const)
			expect(readSurfacePresentation(display, hull)(member)).toEqual({
				tone: 'structure',
				opacity: 1
			});
		expect(readStrokeOpacity(member, 'transparency', true)).toBe(member.stroke?.opacity ?? 1);
	}
});

test('the clear pane and graphite recess stay distinct from the hull in both paper modes', () => {
	const glazing = { ...body, opacity: clearGlazingOpacity } satisfies Surface;
	const recess = { color: '--scheme-recess', finish: 'matte', surfaceRole: 'structure' } as const;
	const drawing = readSurfacePresentation('drawing', hull);
	const transparency = readSurfacePresentation('transparency', hull);
	expect(drawing(glazing).tone).toBe('drawing');
	expect(transparency(glazing).opacity).toBeLessThan(transparency(body).opacity);
	for (const read of [drawing, transparency])
		expect(read(recess)).toEqual({ tone: 'structure', opacity: 1 });
});

test('a house wall painted with the material flow token still reads as a body', () => {
	const wall = resolveSurfaces(houseExample(), accent('--cat-living')).find(
		({ id }) => id === 'body'
	);
	if (!wall) throw new Error('Expected the projected wall');
	for (const surfaceRole of [undefined, 'body'] as const) {
		const drawable = { ...wall, surfaceRole };
		expect(readSurfacePresentation('normal', hull)(drawable)).toEqual({
			tone: 'authored',
			opacity: 1
		});
		expect(readSurfacePresentation('drawing', hull)(drawable)).toEqual({
			tone: 'drawing',
			opacity: 1
		});
		expect(readSurfacePresentation('transparency', hull)(drawable)).toEqual({
			tone: 'hull',
			opacity: hull
		});
		expect(readStrokeOpacity(drawable, 'transparency', true)).toBeLessThan(1);
		expect(readStrokeOpacity(drawable, 'transparency', false)).toBe(1);
	}
	expect(readStrokeOpacity({ ...wall, surfaceRole: 'flow' }, 'transparency', true)).toBe(1);
});

test('switches modes and CSS schemes while retaining submitted geometry', async () => {
	await withHeadlessStage(({ stage, setScheme, draw, canvas }) => {
		const drawables: Drawable[] = [
			{
				...body,
				opacity: undefined,
				id: 'shell',
				shape: { kind: 'box', size: [2, 2, 2], center: [0, 0, 1], rotation: 0 }
			}
		];
		stage.show(drawables);
		draw();
		const builds = stage.read().geometryBuildCount;
		expect(builds).toBeGreaterThan(0);
		for (const scheme of ['workshop', 'facet', 'pastel', 'gradient', 'graphite']) {
			setScheme(scheme);
			draw();
			expect(canvas.dataset.stageDrawableBuilds).toBe(String(builds));
		}
		for (const display of ['drawing', 'transparency', 'normal'] as const) {
			stage.setDisplay(display);
			draw();
			expect(stage.read().display).toBe(display);
			expect(stage.read().geometryBuildCount).toBe(builds);
		}
	});
});
