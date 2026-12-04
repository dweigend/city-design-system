import type { Locator } from '@playwright/test';
import { distinctPixels } from './fixtures';

export async function readShotStage(stage: Locator, software: boolean) {
	const ready = stage.locator('canvas[data-stage-ready="true"]');
	const unavailable = stage.getByRole('status').filter({ hasText: 'WebGPU' });
	await ready.or(unavailable).waitFor({ timeout: 60_000 });
	if (await unavailable.isVisible()) throw Error('The stage could not initialise WebGPU');
	const { stageHardware, stageAdapter } = await ready.evaluate((canvas) => canvas.dataset);
	if (
		!stageAdapter ||
		(software
			? stageHardware !== 'false' || !/swiftshader/i.test(stageAdapter)
			: stageHardware !== 'true' || /swiftshader|llvmpipe|lavapipe|software/i.test(stageAdapter))
	)
		throw Error('Unexpected WebGPU renderer: ' + stageAdapter);
	if (!(await distinctPixels(ready))) throw Error('Blank WebGPU stage: ' + stageAdapter);
	return stageAdapter;
}
