import { expect, test } from 'bun:test';
import type { Drawable } from '../surface';
import { withHeadlessStage } from './stage.test-fixture';

test.each([false, true])('sets a shown part transform with presentation %s', async (present) => {
	await withHeadlessStage(({ stage, draw, canvas, readPending, readStyleReads, setScheme }) => {
		const terrain: Drawable = {
			id: 'floor',
			color: '--paper',
			finish: 'terrain',
			shape: {
				kind: 'mesh',
				positions: [-5, -5, 2, 5, -5, 2, 5, 5, 2, -5, 5, 2],
				indices: [0, 1, 2, 0, 2, 3]
			}
		};
		const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 3, 0, 0, 0, 4, 1];
		stage.setView('plan');
		stage.show([terrain], present ? () => [{ ...terrain, color: '--ink' }] : undefined);
		draw();
		const builds = stage.read().geometryBuildCount;
		expect(stage.pickGround([0, 0])?.[2]).toBeCloseTo(2);

		stage.setPartTransform('floor', matrix);
		stage.setDisplay('drawing');
		draw();
		expect(stage.read().display).toBe('drawing');
		expect(stage.pickGround([0, 0])?.[2]).toBeCloseTo(10);
		expect(stage.read().geometryBuildCount).toBe(builds);

		const reads = readStyleReads();
		const frames = canvas.dataset.stageFrames;
		expect(readPending()).toBe(0);
		setScheme('study');
		draw();
		expect(canvas.dataset.stageFrames).not.toBe(frames);
		expect(stage.read().display).toBe('drawing');
		expect(readStyleReads()).toBeGreaterThan(reads);

		expect(() => stage.setPartTransform('floor', matrix.with(12, 1))).toThrow(RangeError);
		stage.show([terrain]);
		draw();
		expect(stage.pickGround([0, 0])?.[2]).toBeCloseTo(2);
		expect(stage.read().geometryBuildCount).toBe(builds);
	});
});
