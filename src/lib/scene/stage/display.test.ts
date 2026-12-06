import { expect, test } from 'bun:test';
import { houseExample } from '../../core/object';
import { portalExample } from '../../domain/structure';
import { projectStructure } from '../structure-projection';
import { accent, resolveSurfaces, type Drawable, type Surface } from '../surface';
import { withHeadlessStage } from './stage.test-fixture';
import { readStrokeOpacity, readSurfacePresentation } from './style';

const hull = 0.3;
const body = {
	color: '--scheme-shell',
	finish: 'glass',
	surfaceRole: 'body',
	opacity: '--alpha-acrylic',
	preserveColor: true
} as const satisfies Surface;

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
