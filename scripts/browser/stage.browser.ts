import { expect, type Locator, type Page } from '@playwright/test';
import {
	capture,
	cameraState,
	canvasCenter,
	choose,
	distinctPixels,
	expectCameraReset,
	expectNoMeasurements,
	expectStageIdle,
	expectStageRests,
	expectNoAnimationFrames,
	heroCanvas,
	journeys,
	mouseDrag,
	open,
	openStage,
	openLandscape,
	readyStages,
	renderedChange,
	viewportWidth
} from './fixtures';
import { rendererName } from './renderer';

journeys('renders the module study with the grid guide', async ({ page }, testInfo) => {
	const study = page.getByRole('region', { name: 'Module study' });
	const stage = await openStage(page, '/architecture/modules', study);
	const guide = study.getByRole('switch', { name: 'Grid guide' });
	await expect(guide).not.toBeChecked();
	const before = await stage.screenshot();
	await guide.click();
	await expect(guide).toBeChecked();
	await expect.poll(async () => (await stage.screenshot()).equals(before)).toBe(false);
	await expect.poll(() => distinctPixels(stage)).toBe(true);
	const renderer = rendererName();
	await study.screenshot({ path: testInfo.outputPath(`grid-guide-${renderer}.png`) });
});

journeys('renders the landscape shell and coalesces rapid runoff changes', async ({ page }) => {
	const url = new URL('/landscape', process.env.CITY_BROWSER_URL);
	const response = await page.request.get(url.href);
	expect(response.status()).toBe(200);
	const html = await response.text();
	expect(html).toContain('New terrain');
	expect(html).not.toContain('data-draw-ms');
	expect(html).not.toContain('Water share');
	expect(html).toContain('Landscape API parameters');

	await page.addInitScript(() => {
		const OriginalChannel = window.MessageChannel;
		const sent: { revision: number; preset: string; values: { runoff: number } }[] = [];
		const replies = new Map<number, () => void>();
		class HeldChannel extends OriginalChannel {
			constructor() {
				super();
				const { port1 } = this;
				const post = port1.postMessage.bind(port1);
				port1.postMessage = (
					data: unknown,
					options?: StructuredSerializeOptions | Transferable[]
				) => {
					if (data && typeof data === 'object' && 'preset' in data)
						sent.push(data as (typeof sent)[number]);
					if (Array.isArray(options)) post(data, options);
					else post(data, options);
				};
				Object.defineProperty(port1, 'onmessage', {
					set: (handler: MessagePort['onmessage']) => {
						port1.addEventListener('message', (event: MessageEvent<unknown>) => {
							const { data } = event;
							if (!data || typeof data !== 'object' || !('revision' in data) || sent.length === 1)
								handler?.call(port1, event);
							else replies.set(sent.length, () => handler?.call(port1, event));
						});
						port1.start();
					}
				});
			}
		}
		window.MessageChannel = HeldChannel;
		Object.assign(window, {
			landscapeRequests: sent,
			releaseLandscapeReply: (number: number) => {
				const reply = replies.get(number);
				replies.delete(number);
				reply?.();
				return reply !== undefined;
			}
		});
	});
	const canvas = await openLandscape(page);
	await expectNoMeasurements(page.locator('.demo-shell'));
	const builds = Number(await canvas.getAttribute('data-stage-drawable-builds'));
	const slider = page.getByRole('slider', { name: 'Runoff (ratio)', exact: true });
	const initial = Number(await slider.getAttribute('aria-valuenow'));
	await slider.focus();
	for (let i = 0; i < 4; i++) await slider.press('ArrowRight');
	const last = Number(await slider.getAttribute('aria-valuenow'));
	expect(last).toBeGreaterThan(initial);
	const requests = () =>
		page.evaluate(() => {
			const sent = Reflect.get(window, 'landscapeRequests') as {
				revision: number;
				preset: string;
				values: { runoff: number };
			}[];
			return sent.map(({ revision, preset, values }) => ({
				revision,
				preset,
				runoff: Number((values.runoff ?? 1).toFixed(2))
			}));
		});
	await expect.poll(requests).toHaveLength(2);
	const [first, second] = await requests();
	expect(first).toEqual({ revision: 1, preset: 'landscape/overview', runoff: initial });
	expect(second.preset).toBe('landscape/overview');
	expect(second.runoff).toBeLessThan(last);
	const release = (number: number) =>
		page.evaluate(
			(n) =>
				(
					window as Window & { releaseLandscapeReply?: (n: number) => boolean }
				).releaseLandscapeReply?.(n),
			number
		);
	await expect.poll(() => release(2)).toBe(true);
	await expect
		.poll(requests)
		.toEqual([first, second, { revision: 5, preset: 'landscape/overview', runoff: last }]);
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', String(builds));
	await expect.poll(() => release(3)).toBe(true);
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-drawable-builds')))
		.toBeGreaterThan(builds);
	await expect(page.getByRole('alert')).toHaveCount(0);
});

async function trackTerrainJobs(page: Page) {
	await page.addInitScript(() => {
		const post = Worker.prototype.postMessage;
		let jobs = 0;
		Object.defineProperty(window, 'terrainJobs', { get: () => jobs });
		Worker.prototype.postMessage = function (
			this: Worker,
			message: unknown,
			options?: Transferable[] | StructuredSerializeOptions
		) {
			jobs++;
			if (Array.isArray(options)) post.call(this, message, { transfer: options });
			else post.call(this, message, options);
		};
	});
	return () => page.evaluate(() => Reflect.get(window, 'terrainJobs'));
}

journeys(
	'navigates the desktop landscape camera without model work or idle frames (#168)',
	async ({ page }) => {
		const readJobs = await trackTerrainJobs(page);
		const canvas = await openLandscape(page);
		const initial = await cameraState(canvas);
		const builds = await canvas.getAttribute('data-stage-drawable-builds');
		const jobs = await readJobs();
		expect(jobs).toBe(1);

		await mouseDrag(page, canvas);
		await expect
			.poll(async () => (await cameraState(canvas)).direction)
			.not.toBe(initial.direction);
		const orbit = await cameraState(canvas);
		expect(orbit.center).toBe(initial.center);
		expect(orbit.width).toBe(initial.width);

		await mouseDrag(page, canvas, 'right');
		await expect.poll(async () => (await cameraState(canvas)).center).not.toBe(orbit.center);
		const rightPan = await cameraState(canvas);
		expect(rightPan.direction).toBe(orbit.direction);
		await page.keyboard.down('Shift');
		await mouseDrag(page, canvas);
		await page.keyboard.up('Shift');
		await expect.poll(async () => (await cameraState(canvas)).center).not.toBe(rightPan.center);
		const shiftPan = await cameraState(canvas);
		expect(shiftPan.direction).toBe(orbit.direction);
		expect(shiftPan.width).toBe(initial.width);

		await page.getByRole('button', { name: 'Reset view' }).focus();
		const { x, y } = await canvasCenter(canvas);
		await page.mouse.move(x, y);
		const scroll = await page.evaluate(() => scrollY);
		await page.mouse.wheel(0, 100);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll);
		expect(await cameraState(canvas)).toEqual(shiftPan);

		await canvas.focus();
		const focused = await canvasCenter(canvas);
		await page.mouse.move(focused.x, focused.y);
		await page.mouse.wheel(0, -180);
		await expect.poll(async () => (await cameraState(canvas)).width).toBeLessThan(initial.width);
		await page.getByRole('button', { name: 'Reset view' }).click();
		await expect.poll(() => cameraState(canvas)).toEqual(initial);
		const view = page.getByRole('radiogroup', { name: 'View' });
		for (const [label, mode] of [
			['Plan', 'plan'],
			['Iso', 'iso']
		]) {
			await view.getByRole('radio', { name: label, exact: true }).click();
			await expect(canvas).toHaveAttribute('data-stage-view', mode);
			await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
		}
		const frame = Number(await canvas.getAttribute('data-stage-frames'));
		await page.setViewportSize({ width: 1200, height: 800 });
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
			.toBeGreaterThan(frame);
		await expectStageIdle(page, canvas);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
		expect(await readJobs()).toBe(jobs);
	}
);

journeys('keeps the slim header sticky over interface controls on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	await open(page, '/interface');
	const banner = page.getByRole('banner');
	const theme = banner.getByRole('radiogroup', { name: 'Theme' });
	const slider = page.getByRole('slider', { name: 'Height', exact: true });
	const tower = page.getByRole('radio', { name: 'Tower', exact: true });
	expect((await banner.boundingBox())?.height).toBeLessThanOrEqual(44);
	await tower.scrollIntoViewIfNeeded();
	await expect(tower).toBeInViewport({ ratio: 1 });
	const tile = await tower.boundingBox();
	if (!tile) throw new Error('The specimen tile needs a layout box');
	// Every drawn face stays inside its tile instead of crossing the border.
	for (const face of await tower.locator('polygon').all()) {
		const box = await face.boundingBox();
		expect(box?.y).toBeGreaterThanOrEqual(tile.y);
		expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(tile.y + tile.height);
	}
	await slider.scrollIntoViewIfNeeded();
	await page.mouse.wheel(0, 120);
	await expect(slider).toBeInViewport();
	expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
	expect((await banner.boundingBox())?.y).toBe(0);
	await slider.focus();
	await slider.press('ArrowRight');
	await expect(slider).toHaveAttribute('aria-valuenow', '5');
	for (const name of ['Light', 'Dark']) {
		const radio = theme.getByRole('radio', { name, exact: true });
		await radio.click();
		await expect(radio).toBeChecked();
		await expect(radio).toHaveAttribute('title', name);
		await expect(page.locator('html')).toHaveAttribute('data-theme', name.toLowerCase());
		// Frame the specimen tiles and the slider under the stuck header.
		await tower.evaluate((element) =>
			element.closest('.control-sample')?.scrollIntoView({ block: 'start' })
		);
		expect((await banner.boundingBox())?.y).toBe(0);
		await expect(tower).toBeInViewport({ ratio: 1 });
		await capture(page, `interface-${name.toLowerCase()}-${viewport.width}`);
	}
	expect(await viewportWidth(page)).toBe(viewport.width);
});

journeys('floats the desktop sidebar over the view and docks it beside code', async ({ page }) => {
	const canvas = await openLandscape(page);
	const hero = page.getByRole('region', { name: 'River valley' });
	const sidebar = hero.getByRole('complementary', { name: 'River valley controls' });
	const plan = sidebar.getByRole('radio', { name: 'Plan' });
	async function boxes() {
		const view = await canvas.boundingBox();
		const panel = await sidebar.boundingBox();
		if (!view || !panel) throw new Error('Expected canvas and sidebar boxes');
		return { view, panel };
	}
	// The view takes the hero's full width; the sidebar floats over its top right.
	await expect(sidebar).toHaveCSS('position', 'absolute');
	await expect(sidebar).toHaveCSS('backdrop-filter', /^blur/);
	await expect(sidebar).toHaveCSS('border-radius', '0px');
	const heroBox = await hero.boundingBox();
	let { view, panel } = await boxes();
	expect(view.width).toBeGreaterThan((heroBox?.width ?? 0) - 4);
	expect(panel.x).toBeGreaterThan(view.x + view.width / 2);
	expect(panel.x + panel.width).toBeLessThan(view.x + view.width);
	expect(panel.y).toBeGreaterThan(view.y);
	expect(panel.y + panel.height).toBeLessThan(view.y + view.height);
	await capture(hero, 'landscape-float-1366');
	// The hide toggle is always there and works from the keyboard, keeping focus on itself.
	await sidebar.getByRole('button', { name: 'Hide controls' }).focus();
	await page.keyboard.press('Enter');
	const show = sidebar.getByRole('button', { name: 'Show controls' });
	await expect(show).toBeFocused();
	await expect(plan).toBeHidden();
	expect((await boxes()).panel.height).toBeLessThan(panel.height / 3);
	await capture(hero, 'landscape-float-hidden-1366');
	await page.keyboard.press('Enter');
	await expect(plan).toBeVisible();
	// Code docks the sidebar beside the view, and closing it floats the sidebar again.
	const code = sidebar.getByRole('button', { name: 'Code', exact: true });
	await code.click();
	await expect(hero.getByRole('region', { name: 'Preset source' })).toBeVisible();
	await expect(sidebar).toHaveCSS('position', 'static');
	({ view, panel } = await boxes());
	expect(panel.x).toBeGreaterThanOrEqual(view.x + view.width - 1);
	await code.click();
	await expect(sidebar).toHaveCSS('position', 'absolute');
});

journeys('keeps the landscape stage and controls through fullscreen and exit', async ({ page }) => {
	const canvas = await openLandscape(page);
	const original = await canvas.elementHandle();
	const builds = await canvas.getAttribute('data-stage-drawable-builds');
	expect(Number(builds)).toBeGreaterThan(0);
	const enter = page.getByRole('button', { name: 'Enter fullscreen' });
	const exit = page.getByRole('button', { name: 'Exit fullscreen' });
	const plan = page.getByRole('radio', { name: 'Plan' });

	async function expectSameStage(fullscreen: boolean, previousFrame: number) {
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
			.toBeGreaterThan(previousFrame);
		await expect(page.locator(heroCanvas)).toHaveCount(1);
		expect(
			await original.evaluate(
				(element) => element === document.querySelector('.chapter-hero canvas')
			)
		).toBe(true);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
		expect(
			await canvas.evaluate((element) => document.fullscreenElement?.contains(element) ?? false)
		).toBe(fullscreen);
	}

	let previousFrame = Number(await canvas.getAttribute('data-stage-frames'));
	await enter.click();
	await expect(exit).toBeVisible();
	await expectSameStage(true, previousFrame);
	await expect(plan).toBeInViewport({ ratio: 1 });
	// The stage fills the screen and the translucent sidebar floats over it.
	const floating = page.locator('.demo-shell:fullscreen > .sidebar');
	await expect(floating).toBeInViewport();
	await expect(floating).toHaveCSS('position', 'absolute');
	await expect(floating).toHaveCSS('backdrop-filter', /blur/);
	const screenBox = await page.locator('.demo-shell:fullscreen').boundingBox();
	const fullBox = await canvas.boundingBox();
	expect(fullBox?.width).toBeCloseTo(screenBox?.width ?? 0, 0);
	expect(fullBox?.height).toBeCloseTo(screenBox?.height ?? 0, 0);
	await capture(page, 'landscape-fullscreen-1366');
	await expectStageRests(page, canvas);
	const shownFrame = await canvas.getAttribute('data-stage-frames');
	const hide = page.getByRole('button', { name: 'Hide controls' });
	await hide.click();
	await expect(plan).toBeHidden();
	await page.getByRole('button', { name: 'Show controls' }).click();
	await expect(plan).toBeVisible();
	await expectStageRests(page, canvas);
	expect(await canvas.getAttribute('data-stage-frames')).toBe(shownFrame);
	await plan.click();
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	previousFrame = Number(await canvas.getAttribute('data-stage-frames'));
	await exit.click();
	await expect(enter).toBeFocused();
	await expectSameStage(false, previousFrame);
	await expectStageIdle(page, canvas);
});

journeys('opens the landscape side-lake deep link in Plan', async ({ page }) => {
	const canvas = await openLandscape(page, '/landscape?seed=42&relief=1&view=plan');
	const hero = page.getByRole('region', { name: 'River valley' });
	await expect(hero.getByRole('combobox', { name: 'Preset' })).toHaveText(
		'Tributary and side-lake'
	);
	await expect(hero.getByText('Seed 42', { exact: true })).toBeVisible();
	await expect(hero.getByRole('slider', { name: 'Relief (ratio)' })).toHaveAttribute(
		'aria-valuenow',
		'1'
	);
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
});

// A reader who scrolls the phone fullscreen sheet must not stop on a heading or label cut by
// the sheet's upper edge.
journeys('scrolls the City fullscreen sheet on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	await open(page, '/city?seed=42&step=01');
	await readyStages(page, 1);
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	await hero.getByRole('button', { name: 'Terrain and profile' }).click();
	await hero
		.getByRole('radiogroup', { name: 'City steps' })
		.getByRole('radio', { name: 'Districts' })
		.click();
	await hero.getByRole('button', { name: 'Enter fullscreen' }).click();
	await expect(page.locator('.demo-shell:fullscreen')).toHaveCount(1);
	await page.setViewportSize(viewport);
	const body = page.locator('.demo-shell:fullscreen .sidebar-body');
	await expect.poll(() => body.evaluate((el) => el.scrollHeight > el.clientHeight * 2)).toBe(true);
	const readTop = () => body.evaluate((el) => el.scrollTop);
	const end = await body.evaluate((el) => el.scrollHeight - el.clientHeight);
	for (const delta of [70, 130, 170, 210, 260]) {
		const before = await readTop();
		if (before >= end) break;
		await body.evaluate((el, top) => el.scrollBy({ top }), delta);
		await expect.poll(readTop).toBeGreaterThan(before);
		let last = -1;
		await expect
			.poll(async () => {
				const top = await readTop();
				const settled = top === last;
				last = top;
				return settled;
			})
			.toBe(true);
		const cut = await body.evaluate((el) => {
			const edge = el.getBoundingClientRect().top;
			// Section headings and field labels; buttons styled as labels are controls, not headings.
			return [...el.querySelectorAll('.control-accordion-trigger, .label:not(button)')]
				.map((label) => ({
					text: label.textContent?.trim(),
					rect: label.getBoundingClientRect()
				}))
				.filter(({ rect }) => rect.height > 0 && rect.top < edge - 1 && rect.bottom > edge + 1)
				.map(({ text }) => text);
		});
		expect(cut).toEqual([]);
	}
	await capture(page, 'city-fullscreen-scrolled-390');
});

journeys('keeps the city hero and fullscreen sidebar usable on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	await page.emulateMedia({ colorScheme: 'dark' });
	const canvas = await openStage(page, '/city?seed=42&step=01');
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const steps = hero.getByRole('radiogroup', { name: 'City steps' });
	const plan = steps.getByRole('radio', { name: 'Plan', exact: true });
	const lattice = steps.getByRole('radio', { name: 'Lattice', exact: true });
	const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
	const exit = hero.getByRole('button', { name: 'Exit fullscreen' });
	const focus = hero.getByRole('combobox', { name: 'Focus', exact: true });
	const disclosure = hero.getByRole('button', { name: 'Terrain and profile' });
	const terrainSliders = ['Meander', 'Relief', 'Runoff'].map((name) =>
		page.getByRole('slider', { name, exact: true })
	);
	const profile = page.getByRole('radiogroup', { name: 'Profile' });
	const view = hero.getByRole('radiogroup', { name: 'View' });

	const sidebar = hero.getByRole('complementary');
	await expect(canvas).toBeInViewport({ ratio: 1 });
	await expect(enter).toBeInViewport({ ratio: 1 });
	await capture(hero, 'city-390');
	await expect(plan).toBeChecked();
	for (const slider of terrainSliders) await expect(slider).toBeHidden();
	await disclosure.click();
	for (const slider of terrainSliders) await expect(slider).toBeVisible();
	await expect(profile).toHaveCount(0);
	await steps.getByRole('radio', { name: 'Districts' }).click();
	await expect(profile.getByRole('radio', { name: 'Auto' })).toBeChecked();
	await profile.getByRole('radio', { name: 'True scale' }).click();
	await expect(profile.getByRole('radio', { name: 'True scale' })).toBeChecked();
	await disclosure.click();
	for (const slider of terrainSliders) await expect(slider).toBeHidden();
	await expect(profile).toBeHidden();
	await lattice.click();
	await expect(hero.locator('.demo-stage')).toHaveAttribute('aria-busy', 'false');
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(hero.getByRole('combobox', { name: 'Lattice' })).toBeVisible();
	await expect(enter).toBeInViewport({ ratio: 1 });
	expect(await viewportWidth(page)).toBe(viewport.width);

	await view.getByRole('radio', { name: 'Plan' }).click();
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	await renderedChange(canvas, () => canvas.press('ArrowRight'));
	await enter.focus();
	const pannedFrame = await canvas.screenshot();
	const fullscreen = page.locator('.demo-shell:fullscreen');
	await enter.click();
	await expect(fullscreen.locator('canvas')).toHaveCount(1);
	// Headless Chromium initially enters fullscreen at its virtual display size.
	await page.setViewportSize(viewport);
	await expect
		.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight })))
		.toEqual(viewport);
	const canvasBox = await canvas.boundingBox();
	const sidebarBox = await sidebar.boundingBox();
	if (!canvasBox || !sidebarBox) throw new Error('Expected fullscreen canvas and sidebar boxes');
	expect(sidebarBox.x).toBeGreaterThan(canvasBox.x);
	expect(sidebarBox.x + sidebarBox.width).toBeLessThan(canvasBox.x + canvasBox.width);
	// The sheet docks under the view, which keeps the full width above it.
	expect(canvasBox.y).toBe(0);
	expect(canvasBox.width).toBe(viewport.width);
	expect(sidebarBox.y).toBeGreaterThanOrEqual(canvasBox.y + canvasBox.height - 1);
	expect(sidebarBox.y + sidebarBox.height).toBeLessThan(viewport.height);
	await expect(sidebar).toHaveCSS('backdrop-filter', /^blur/);
	await capture(fullscreen, `city-fullscreen-${viewport.width}`);
	const hide = sidebar.getByRole('button', { name: 'Hide controls' });
	await hide.click();
	await expect(focus).toBeHidden();
	// Without the sheet the view takes the whole screen.
	await expect.poll(async () => (await canvas.boundingBox())?.height).toBe(viewport.height);
	await expect(sidebar.getByRole('button', { name: 'Show controls' })).toBeInViewport({
		ratio: 1
	});
	await capture(page, `city-fullscreen-hidden-${viewport.width}`);
	await sidebar.getByRole('button', { name: 'Show controls' }).click();
	await expect(focus).toBeVisible();

	await exit.click();
	await expect(enter).toBeFocused();
	await expect(fullscreen).toHaveCount(0);
	await expectStageRests(page, canvas);
	expect((await canvas.screenshot()).equals(pannedFrame)).toBe(true);
});

journeys(
	'keeps structural controls and camera reset in the mobile fullscreen sidebar',
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		const canvas = await openStage(page, '/architecture/structure?scene=portal');
		const hero = page.getByRole('region', { name: 'Structural member study' });
		await expectCameraReset(hero, canvas);
		const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
		await enter.click();
		await expect(page.locator('.chapter-hero:fullscreen')).toHaveCount(1);
		await choose(page, 'Frame', 'Tied truss');
		await expect(canvas).toHaveAccessibleName(/^Tied truss/);
		await capture(hero, 'structure-fullscreen-390');
		await hero.getByRole('button', { name: 'Exit fullscreen' }).click();
		await expect(enter).toBeFocused();
		expect(await viewportWidth(page)).toBe(390);
	}
);

// Protects the stage's three.js demand-render and teardown lifecycle on upgrades: a mounted stage
// must render a frame, stay idle without spinning requestAnimationFrame, and release cleanly on unmount.
journeys(
	'renders landscape on demand, stays idle and tears down cleanly after unmount',
	async ({ page }) => {
		const canvas = await openLandscape(page);
		const framesAtIdle = Number(await canvas.getAttribute('data-stage-frames'));
		expect(framesAtIdle).toBeGreaterThan(0);

		await expectStageIdle(page, canvas);

		await page.getByRole('link', { name: 'City Design System', exact: true }).click();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.locator('canvas[data-stage-ready]')).toHaveCount(0);
		await expectNoAnimationFrames(page);
	}
);

// A chapter explains itself in three rows under its hero (UI-3, #177). Each mini view is a still,
// and one stage beside the hero's serves all of them. Only a browser can show that the stills
// hold a picture, that the page never opens a third stage and that the live stage moves between
// rows, returns to the still and leaves the hero alone.
const explainerChapters = [
	{
		route: '/landscape',
		titles: ['Hills from seeded relief', 'Runoff joins downhill', 'A meander in section']
	},
	{
		route: '/city',
		titles: ['Ground Grid', 'Parcels & Lanes', 'Vertical Lattice (Storeys)']
	}
] as const;
const everyStage = 'canvas[data-stage-ready="true"]';

async function trackWorkers(page: Page) {
	await page.addInitScript(() => {
		const OriginalWorker = window.Worker;
		const opened: string[] = [];
		window.Worker = class extends OriginalWorker {
			constructor(url: string | URL, options?: WorkerOptions) {
				super(url, options);
				opened.push(String(url));
			}
		};
		Object.assign(window, { openedWorkers: opened });
	});
	return () =>
		page.evaluate(() =>
			(Reflect.get(window, 'openedWorkers') as string[]).filter((url) => /explainers/.test(url))
		);
}

/** Every still shows its picture, the live stage or nothing yet, in row order. */
async function expectStills(frames: Locator, states: readonly string[]) {
	await expect
		.poll(() => frames.evaluateAll((all) => all.map((frame) => frame.getAttribute('data-state'))))
		.toEqual(states);
}

/** Reads a still's own pixels: its 2D canvas keeps the copy of the rendered frame. */
function stillColors(still: Locator) {
	return still.evaluate((canvas: HTMLCanvasElement) => {
		const context = canvas.getContext('2d');
		if (!context || canvas.width < 2) return 0;
		const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
		const colors = new Set<number>();
		for (let i = 0; i < data.length && colors.size < 8; i += 4 * 97)
			colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
		return colors.size;
	});
}

for (const { route, titles } of explainerChapters) {
	const viewport = { width: 390, height: 844 };
	journeys(
		`explains ${route} in three stills with one live stage at ${viewport.width}px`,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			const readWorkers = route === '/landscape' ? await trackWorkers(page) : undefined;
			const hero = await openStage(page, route);
			const section = page.getByRole('region', { name: 'How it works' });
			const rows = section.getByRole('listitem');
			await expect(rows).toHaveCount(3);
			await expect(section.getByRole('heading', { level: 3 })).toHaveText([...titles]);

			// Out of reach the section is text only: no worker, no second stage.
			const top = await section.evaluate((element) => element.getBoundingClientRect().top);
			if (readWorkers && top > 2 * viewport.height) {
				await expect(section).toHaveAttribute('data-stills', 'idle');
				expect(await readWorkers()).toEqual([]);
				await expect(page.locator(everyStage)).toHaveCount(1);
			}

			await section.scrollIntoViewIfNeeded();
			await expect(section).toHaveAttribute('data-stills', 'ready', { timeout: 60_000 });
			const stills = section.getByRole('img');
			await expect(stills).toHaveCount(3);
			for (const still of await stills.all()) {
				await expect(still).toHaveAttribute('data-captures', '1');
				expect(await stillColors(still)).toBeGreaterThan(1);
			}
			await capture(section, `explainers-${route.slice(1)}-390`);
			expect(await viewportWidth(page)).toBe(viewport.width);
			if (!readWorkers) return;
			expect(await readWorkers()).toHaveLength(1);
			const frames = section.locator('.stage-still');
			await expectStills(frames, ['still', 'still', 'still']);
			const stage = section.locator(everyStage);
			await expect(stage).toBeHidden();

			// Parked, the stage renders nothing.
			const parked = Number(await stage.getAttribute('data-stage-frames'));
			await page.waitForTimeout(300);
			expect(Number(await stage.getAttribute('data-stage-frames'))).toBe(parked);

			// The one stage moves into the row in use and on to the next.
			const element = await stage.elementHandle();
			const second = rows.nth(1);
			await second.getByRole('button', { name: 'Explore in 3D' }).click();
			await expectStills(frames, ['still', 'live', 'still']);
			await expect(section).toHaveAttribute('data-stills', 'live');
			await expect(second.locator(everyStage)).toBeVisible();
			await expect
				.poll(async () => Number(await stage.getAttribute('data-stage-frames')))
				.toBeGreaterThan(parked);
			const moved = Number(await stage.getAttribute('data-stage-frames'));

			const third = rows.nth(2);
			await third.getByRole('button', { name: 'Explore in 3D' }).click();
			await expectStills(frames, ['still', 'still', 'live']);
			await expect(third.locator(everyStage)).toBeVisible();
			await expect
				.poll(async () => Number(await stage.getAttribute('data-stage-frames')))
				.toBeGreaterThan(moved);
			expect(await stage.evaluate((canvas, first) => canvas === first, element)).toBe(true);
			await expect(page.locator(everyStage)).toHaveCount(2);

			// Keyboard: the button leads to the live view, and Escape returns to the still.
			const back = third.getByRole('button', { name: 'Back to still' });
			await expect(back).toBeFocused();
			await page.keyboard.press('Tab');
			await expect(third.locator(everyStage)).toBeFocused();
			await page.keyboard.press('Escape');
			await expectStills(frames, ['still', 'still', 'still']);
			await expect(third.getByRole('button', { name: 'Explore in 3D' })).toBeFocused();
			await expect(section).toHaveAttribute('data-stills', 'ready');

			// Keep the mouse outside the stills while keyboard focus scrolls between rows.
			await page.mouse.move(0, 0);
			// Focus that leaves the row ends its live view, as a leaving pointer does.
			await page.keyboard.press('Enter');
			await expectStills(frames, ['still', 'still', 'live']);
			await page.keyboard.press('Shift+Tab');
			await expect(second.getByRole('button', { name: 'Explore in 3D' })).toBeFocused();
			await expectStills(frames, ['still', 'still', 'still']);
			await expect(section).toHaveAttribute('data-stills', 'ready');

			// A new theme makes every still outdated; they are taken again from the kept scenes.
			await page
				.getByRole('radiogroup', { name: 'Theme' })
				.getByRole('radio', { checked: false })
				.click();
			for (const still of await stills.all())
				await expect(still).toHaveAttribute('data-captures', '2');
			await expect(section).toHaveAttribute('data-stills', 'ready');
			expect(await readWorkers()).toHaveLength(1);
			await capture(section, `explainers${route.replace('/', '-')}-${viewport.width}-dark`);

			// The hero kept its own stage, and leaving the page with a parked stage is clean.
			await expect(hero).toHaveAttribute('data-stage-ready', 'true');
			await open(page, '/interface');
		}
	);
}

// A mouse that rests on a still explores it and one that only passes starts nothing.
journeys('moves the live stage with the mouse and returns to the still', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await open(page, '/landscape');
	const section = page.getByRole('region', { name: 'How it works' });
	await section.scrollIntoViewIfNeeded();
	await expect(section).toHaveAttribute('data-stills', 'ready', { timeout: 60_000 });
	const frames = section.locator('.stage-still');
	await frames.first().hover();
	await expectStills(frames, ['live', 'still', 'still']);
	const stage = section.locator(everyStage);
	const initial = await cameraState(stage);
	await mouseDrag(page, stage);
	await expect.poll(async () => (await cameraState(stage)).direction).not.toBe(initial.direction);
	await section.getByRole('heading', { level: 2 }).hover();
	await expectStills(frames, ['still', 'still', 'still']);
	await expect(page.locator(everyStage)).toHaveCount(2);
});

// Out of reach the parked stage gives its device back after a grace time, and a reader who
// returns gets a new stage in the same slot. A frame that changes its shape, as rows do between
// the desktop and the phone layout, gets a new still instead of a stretched one.
journeys(
	'releases the parked stage, opens it again and retakes stills for a new shape',
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await open(page, '/landscape');
		const section = page.getByRole('region', { name: 'How it works' });
		await section.scrollIntoViewIfNeeded();
		await expect(section).toHaveAttribute('data-stills', 'ready', { timeout: 60_000 });
		const frames = section.locator('.stage-still');
		const stills = section.getByRole('img');
		const shape = (still: Locator) =>
			still.evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.height);
		expect(await shape(stills.first())).toBeCloseTo(4 / 3, 1);

		// A hero in fullscreen covers the explainers, which counts as out of reach.
		await page.getByRole('button', { name: 'Enter fullscreen' }).click();
		await expect(section).toHaveAttribute('data-stills', 'released', { timeout: 15_000 });
		await expect(page.locator(everyStage)).toHaveCount(1);
		await expectStills(frames, ['still', 'still', 'still']);
		await page.getByRole('button', { name: 'Exit fullscreen' }).click();
		await expect(section).toHaveAttribute('data-stills', 'released');

		const first = section.getByRole('listitem').first();
		await first.getByRole('button', { name: 'Explore in 3D' }).click();
		await expectStills(frames, ['live', 'still', 'still']);
		const stage = section.locator(everyStage);
		await expect(stage).toBeVisible();
		await expect(page.locator(everyStage)).toHaveCount(2);
		await first.getByRole('button', { name: 'Back to still' }).click();
		await expectStills(frames, ['still', 'still', 'still']);

		await page.setViewportSize({ width: 390, height: 844 });
		await section.scrollIntoViewIfNeeded();
		for (const still of await stills.all()) {
			await expect(still).toHaveAttribute('data-captures', '2');
			expect(await shape(still)).toBeCloseTo(3 / 2, 1);
			expect(await stillColors(still)).toBeGreaterThan(1);
		}
		await expect(section).toHaveAttribute('data-stills', 'ready');
		await expect(page.locator(everyStage)).toHaveCount(2);
	}
);
