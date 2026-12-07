import type { Locator } from '@playwright/test';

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

async function distinctPixels(canvas: Locator) {
	// The compositor's screenshot can read WebGPU output after presenting the swapchain.
	const png = await canvas.screenshot({
		style: '.demo-shell > .sidebar { opacity: 0 !important; }'
	});
	return canvas.page().evaluate(async (base64) => {
		const image = await createImageBitmap(
			await (await fetch('data:image/png;base64,' + base64)).blob()
		);
		const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
		if (!context) throw new Error('Cannot decode the canvas screenshot');
		context.drawImage(image, 0, 0);
		image.close();
		const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
		for (let i = 4; i < data.length; i += 4) {
			if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return true;
		}
		return false;
	}, png.toString('base64'));
}
