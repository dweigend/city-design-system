import { expect, test, type Locator, type Page } from '@playwright/test';

import { rendererName } from './renderer';

export const softwareRenderer = rendererName() === 'swiftshader';
export const townSwiftShaderTimeoutMs = 45_000;
const stageUnavailable = 'Use a browser with WebGPU to see this view.';
export const journeys = test.extend<{ browserErrors: void }>({
	browserErrors: [
		async ({ page }, use) => {
			await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
				route.fulfill({ status: 200, body: '' })
			);
			const errors: string[] = [];
			page.on('console', (message) => {
				if (message.type() === 'error') {
					const { url } = message.location();
					errors.push(`console: ${message.text()} (${url})`);
				}
			});
			page.on('pageerror', (error) => errors.push('page: ' + error.message));
			await use(undefined);
			expect(errors, 'browser errors').toEqual([]);
		},
		{ auto: true }
	]
});

export async function open(
	page: Page,
	route: string,
	ready = page.getByRole('heading', { level: 1 }).first()
) {
	const origin = process.env.CITY_BROWSER_URL;
	if (!origin) throw new Error('The preview did not report a loopback address');
	const url = new URL(route, origin).href;
	const response = await page.goto(url);
	expect(response?.status()).toBe(200);
	await expect(page).toHaveURL(url);
	await expect(ready).toBeVisible();
	// The shared header selects the current theme once hydration has mounted it.
	const theme = page.getByRole('radiogroup', { name: 'Theme' });
	await expect(theme.getByRole('radio', { checked: true })).toBeVisible();
}

/** Waits for the stages of a page. The one stage that serves a chapter's explainers opens only
 * once they are within reach and closes again, so its own journey counts it. */
export async function readyStages(page: Page, count: number) {
	const stages = page.locator('canvas[data-stage-ready="true"]:not(.chapter-explainers canvas)');
	const fallback = page.getByText(stageUnavailable, { exact: true });
	await expect(stages.first().or(fallback.first())).toBeVisible();
	await expect(fallback, 'This journey requires WebGPU rendering').toHaveCount(0, {
		timeout: 1000
	});
	await expect(stages).toHaveCount(count);
	for (const canvas of await stages.all()) {
		const adapter = await canvas.getAttribute('data-stage-adapter');
		expect(adapter).toBeTruthy();
		if (!softwareRenderer) {
			await expect(canvas).toHaveAttribute('data-stage-hardware', 'true');
			expect(adapter).toMatch(/amd|radeon/i);
			expect(adapter).not.toMatch(/swiftshader|llvmpipe|lavapipe|software/i);
		} else {
			await expect(canvas).toHaveAttribute('data-stage-hardware', 'false');
			expect(adapter).toMatch(/swiftshader/i);
		}
		console.log(`${new URL(page.url()).pathname} WebGPU: ${adapter}`);
	}
	return stages;
}

export async function openStage(page: Page, route: string, ready?: Locator) {
	await open(page, route, ready);
	return (await readyStages(page, 1)).first();
}

export async function distinctPixels(canvas: Locator) {
	// The compositor's screenshot can read WebGPU output after presenting the swapchain.
	const png = await canvas.screenshot(unobstructedCanvas);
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

export async function expectNoMeasurements(hero: Locator) {
	const visible = hero
		.getByRole('term')
		.or(hero.getByRole('definition'))
		.or(hero.locator('dl, data').filter({ visible: true }));
	await expect(visible).toHaveCount(0);
}

export async function choose(page: Page, control: string, option: string) {
	const trigger = page.getByRole('combobox', { name: control, exact: true });
	await trigger.click();
	await page.getByRole('option', { name: option, exact: true }).click();
	await expect(trigger).toHaveText(option);
}

/** Hides the demo sidebar, which floats over the view on a desktop and in fullscreen, so a canvas
 * screenshot shows only the scene and not controls that change with the input. Opacity keeps the
 * focused control focused, which `visibility: hidden` would blur. */
export const unobstructedCanvas = {
	style: '.demo-shell > .sidebar { opacity: 0 !important; }'
};

export async function renderedChange(canvas: Locator, change: () => Promise<void>) {
	const before = await canvas.screenshot(unobstructedCanvas);
	const frame = Number(await canvas.getAttribute('data-stage-frames'));
	await change();
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frame);
	await expect(canvas).toHaveAttribute('data-stage-ready', 'true');
	await expect
		.poll(async () => (await canvas.screenshot(unobstructedCanvas)).equals(before))
		.toBe(false);
}
/** The hero's stage. The explainers below it keep canvases of their own: three stills and,
 * while they are in reach, one shared stage. */
export const heroCanvas = '.chapter-hero canvas';

export async function expectNoAnimationFrames(page: Page) {
	const scheduled = await page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				const original = window.requestAnimationFrame;
				let count = 0;
				window.requestAnimationFrame = (callback) => {
					count++;
					return original.call(window, callback);
				};
				window.setTimeout(() => {
					window.requestAnimationFrame = original;
					resolve(count);
				}, 200);
			})
	);
	expect(scheduled).toBe(0);
}

export async function expectStageIdle(page: Page, canvas: Locator) {
	const frames = await canvas.getAttribute('data-stage-frames');
	await expectNoAnimationFrames(page);
	expect(await canvas.getAttribute('data-stage-frames')).toBe(frames);
}

/** A paused motion stage may still present frames it had already requested, slowly on a
 * software renderer. It must then come to rest and schedule nothing more. */
export async function expectStageRests(page: Page, canvas: Locator) {
	await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
}

export async function openLandscape(page: Page, route = '/landscape') {
	const canvas = await openStage(page, route);
	await expect(canvas).toHaveAttribute('data-stage-drawables', /^[1-9]/);
	return canvas;
}

export async function cameraState(canvas: Locator) {
	return canvas.evaluate((element) => {
		const { stageCenter, stageDirection, stageWidth } = (element as HTMLCanvasElement).dataset;
		const rounded = (value: string | undefined) =>
			value
				?.split(',')
				.map((coordinate) => Math.round(Number(coordinate) * 1e6) / 1e6)
				.join(',');
		return {
			center: rounded(stageCenter),
			direction: rounded(stageDirection),
			width: Number(stageWidth)
		};
	});
}

export async function expectCameraReset(hero: Locator, canvas: Locator) {
	const reset = hero.getByRole('button', { name: 'Reset view' });
	await expect(reset).toBeEnabled();
	const initial = await cameraState(canvas);
	await canvas.press('Equal');
	await expect.poll(async () => (await cameraState(canvas)).width).toBeLessThan(initial.width);
	await reset.click();
	await expect.poll(() => cameraState(canvas)).toEqual(initial);
}

export async function canvasCenter(canvas: Locator) {
	await canvas.scrollIntoViewIfNeeded();
	const box = await canvas.boundingBox();
	if (!box) throw new Error('The canvas needs a layout box');
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function mouseDrag(page: Page, canvas: Locator, button: 'left' | 'right' = 'left') {
	const { x, y } = await canvasCenter(canvas);
	await page.mouse.move(x, y);
	await page.mouse.down({ button });
	await page.mouse.move(x + 54, y - 25, { steps: 4 });
	await page.mouse.up({ button });
}

export const viewportWidth = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth);

export async function capture(target: Locator | Page, name: string) {
	await target.screenshot({ path: journeys.info().outputPath(name + '.png') });
}
