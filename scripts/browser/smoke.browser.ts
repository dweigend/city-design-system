import { expect, type Page } from '@playwright/test';
import {
	distinctPixels,
	expectNoMeasurements,
	journeys,
	open,
	openStage,
	readyStages,
	softwareRenderer,
	townSwiftShaderTimeoutMs
} from './fixtures';
import { chapterRoutes } from './routes';
import { readShotStage } from './shot-stage';

journeys('shot rejects a ready but blank canvas', async ({ page }) => {
	const software = softwareRenderer;
	const adapter = software ? 'SwiftShader probe' : 'Radeon probe';
	await page.setContent(
		`<div class="stage-view"><canvas width="32" height="32"
			data-stage-ready="true" data-stage-hardware="${!software}" data-stage-adapter="${adapter}">
		</canvas></div>`
	);
	const stage = page.locator('.stage-view');
	await expect(readShotStage(stage, software)).rejects.toThrow('Blank WebGPU stage');
	await stage.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
		const context = canvas.getContext('2d');
		if (!context) throw Error('Missing 2D context');
		context.fillRect(0, 0, 16, 16);
	});
	await expect(readShotStage(stage, software)).resolves.toBe(adapter);
});

// Keep failure reports addressable by route without restarting the browser context for each page.
for (const [label, matches] of [
	['chapter pages', (route: string) => !route.slice(1).includes('/')],
	['chapter studies', (route: string) => route.slice(1).includes('/')]
] as const) {
	journeys(`opens ${label} and presents their stages`, async ({ page }) => {
		journeys.setTimeout(240_000);
		for (const [route, count] of chapterRoutes) {
			if (route === '/town' || !matches(route)) continue;
			await journeys.step(route, async () => {
				await open(page, route);
				if (!count) return;
				await expectPixels(page, count);
				await expectChapterHero(page);
				if (route === '/architecture/structure')
					await page.locator('.chapter-hero').screenshot({
						path: journeys.info().outputPath('structure-sidebar.png')
					});
				if (route === '/story') await expect(page.getByText(/^Sandbox handover/)).toBeVisible();
			});
		}
	});
}

journeys('presents the first Town frame while the rest of Town is building', async ({ page }) => {
	if (softwareRenderer) page.setDefaultTimeout(townSwiftShaderTimeoutMs);
	await page.addInitScript(() => {
		const observer = new MutationObserver(() => {
			const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-stage-ready]');
			if (!canvas || !Number(canvas.dataset.stageDrawables)) return;
			canvas.dataset.townFirstFramePending = String(!!document.querySelector('[role="status"]'));
			canvas.dataset.townFirstFrameDrawables = canvas.dataset.stageDrawables;
			observer.disconnect();
		});
		observer.observe(document, {
			subtree: true,
			attributes: true,
			attributeFilter: ['data-stage-frames']
		});
	});
	const canvas = await openStage(page, '/town');
	await expectChapterHero(page);
	await expect(canvas).toHaveAttribute('data-town-first-frame-pending', 'true');
	const firstDrawables = Number(await canvas.getAttribute('data-town-first-frame-drawables'));
	expect(firstDrawables).toBeGreaterThan(0);
	await expect(page.getByRole('status')).toHaveCount(0, { timeout: 60_000 });
	expect(Number(await canvas.getAttribute('data-stage-drawables'))).toBeGreaterThan(firstDrawables);
	await expect.poll(() => distinctPixels(canvas), { timeout: townSwiftShaderTimeoutMs }).toBe(true);
});

async function expectChapterHero(page: Page) {
	const main = page.getByRole('main');
	await expect(main.locator(':scope > .chapter-hero')).toHaveCount(1);
	const hero = main.locator(':scope > .chapter-header + .chapter-hero');
	await expect(hero).toHaveCount(1);
	await expect(hero.getByRole('complementary')).toHaveCount(1);
	await expect(hero.getByRole('button', { name: 'Reset view' })).toBeEnabled();
	await expectNoMeasurements(hero);
}

async function expectPixels(page: Page, count: number) {
	for (const canvas of await (await readyStages(page, count)).all())
		await expect.poll(() => distinctPixels(canvas), { message: 'Stage pixels' }).toBe(true);
}
