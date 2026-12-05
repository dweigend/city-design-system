// These journeys protect the built site's routes, rendering and controls from browser integration
// failures that headless module tests cannot catch. Each test uses the public UI or rendered output.
// Production code must have a user-facing purpose independent of these tests.
import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { required } from '../../src/lib/core/invariant';
import { distinctPixels, journeys, open, readyStages } from './fixtures';
import { chapterRoutes } from './routes';
import { readShotStage } from './shot-stage';

// SwiftShader can take more than 15 seconds to present the whole town after stage startup.
const townSwiftShaderTimeoutMs = 45_000;

journeys('shot rejects a ready but blank canvas', async ({ page }) => {
	const software = process.env.CI === 'true';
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

journeys('renders the module study with the grid guide', async ({ page }, testInfo) => {
	const study = page.getByRole('region', { name: 'Module study' });
	await open(page, '/architecture/modules', study);
	const stage = (await readyStages(page, 1)).first();
	const guide = study.getByRole('switch', { name: 'Grid guide' });
	await expect(guide).not.toBeChecked();
	const before = await stage.screenshot();
	await guide.click();
	await expect(guide).toBeChecked();
	await expect.poll(async () => (await stage.screenshot()).equals(before)).toBe(false);
	await expect.poll(() => distinctPixels(stage)).toBe(true);
	const renderer = process.env.CI === 'true' ? 'swiftshader' : 'hardware';
	await study.screenshot({ path: testInfo.outputPath(`grid-guide-${renderer}.png`) });
});

// Each chapter must open and each stage must show a frame. This catches missing routes,
// client startup failures and blank frames that module tests cannot see. No app hooks are added.
for (const [route, count] of chapterRoutes) {
	journeys(`opens ${route} and renders its stages`, async ({ page }) => {
		const townSwiftShader = route === '/town' && process.env.CI === 'true';
		if (townSwiftShader) page.setDefaultTimeout(townSwiftShaderTimeoutMs);
		if (route === '/town') {
			await page.addInitScript(() => {
				const firstTownFrame = new MutationObserver(() => {
					const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-stage-ready]');
					if (!canvas || !Number(canvas.dataset.stageDrawables)) return;
					canvas.dataset.townFirstFramePending = String(
						!!document.querySelector('[role="status"]')
					);
					canvas.dataset.townFirstFrameDrawables = canvas.dataset.stageDrawables ?? '0';

					firstTownFrame.disconnect();
				});
				firstTownFrame.observe(document, {
					subtree: true,
					attributes: true,
					attributeFilter: ['data-stage-frames']
				});
			});
		}
		await open(page, route);
		if (route === '/landscape') await expectLandscapeFrame(page);
		if (!count) return;
		const stages = await readyStages(page, count);
		const main = page.getByRole('main');
		await expect(main.locator(':scope > .chapter-hero')).toHaveCount(1);
		const hero = main.locator(':scope > .chapter-header + .chapter-hero');
		await expect(hero).toHaveCount(1);
		await expect(hero.getByRole('complementary')).toHaveCount(1);
		await expect(hero.getByRole('button', { name: 'Reset view' })).toBeEnabled();
		await expectNoMeasurements(hero);

		if (route === '/town') {
			const townCanvas = stages.first();
			await expect(townCanvas).toHaveAttribute('data-town-first-frame-pending', 'true');
			const firstDrawables = Number(
				await townCanvas.getAttribute('data-town-first-frame-drawables')
			);
			expect(firstDrawables).toBeGreaterThan(0);
			await expect(page.getByRole('status')).toHaveCount(0, {
				timeout: townSwiftShader ? townSwiftShaderTimeoutMs : 60_000
			});
			expect(Number(await townCanvas.getAttribute('data-stage-drawables'))).toBeGreaterThan(
				firstDrawables
			);
		}
		for (const canvas of await stages.all()) {
			expect(
				await canvas.evaluate((element: HTMLCanvasElement) => element.width * element.height)
			).toBeGreaterThan(0);
			await expect
				.poll(() => distinctPixels(canvas), {
					message: 'The stage should show more than one color',
					timeout: townSwiftShader ? townSwiftShaderTimeoutMs : undefined
				})
				.toBe(true);
		}
		if (route === '/town')
			await expect(page.getByRole('status')).toHaveCount(0, { timeout: 60_000 });
		if (route === '/architecture/structure')
			await hero.screenshot({ path: journeys.info().outputPath('structure-sidebar.png') });
		if (route === '/story') await expect(page.getByText(/^Sandbox handover/)).toBeVisible();
	});
}

const storyReview = process.env.CITY_STORY_REVIEW === '1';
const storyReviewDir =
	process.env.CITY_STORY_REVIEW_DIR ??
	new URL('../../_lokal/story-review/', import.meta.url).pathname;

async function storyShot(page: Page, name: string) {
	if (!storyReview) return;
	await page.mouse.move(0, 0);
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
	await page.screenshot({ path: storyReviewDir + '/' + name + '.png', fullPage: true });
}

async function chooseStoryOption(page: Page, label: string, choice: string) {
	await page.getByRole('combobox', { name: label }).click();
	await page.getByRole('option', { name: choice, exact: true }).click();
}

async function measureStoryOpening(page: Page) {
	await page.addInitScript(() => {
		const observer = new MutationObserver((changes) => {
			for (const { target } of changes) {
				if (
					!(target instanceof HTMLCanvasElement) ||
					!target.getAttribute('aria-label')?.includes('1955') ||
					!document.querySelector('[aria-label="Valley playback"]')
				)
					continue;
				document.documentElement.dataset.storyFirstPlayableMs = performance.now().toFixed(1);
				observer.disconnect();
				break;
			}
		});
		observer.observe(document, {
			subtree: true,
			attributes: true,
			attributeFilter: ['data-stage-frames']
		});
	});
}

async function waitForStoryFrame(canvas: Locator, previous: string | null) {
	await expect.poll(() => canvas.getAttribute('data-stage-frames')).not.toBe(previous);
}

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(
			`renders the /story timeline at ${viewport.width}px in ${colorScheme} mode`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				await page.emulateMedia({ colorScheme });
				await measureStoryOpening(page);
				await open(page, '/story');
				const canvas = (await readyStages(page, 1)).first();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				const original = await canvas.elementHandle();
				const hero = page.getByRole('region', { name: 'Valley through time' });
				const date = hero.locator('.story-date');
				await expect(hero.getByRole('complementary')).toHaveCount(1);
				await expect(hero.locator('.stage-view button')).toHaveCount(0);
				await expectNoMeasurements(hero);
				const years = hero.getByRole('radiogroup', { name: 'Valley year' });
				await expect(date).toHaveText('2030 Handover');
				await expect(hero.getByText(/^Sandbox handover/)).toBeVisible();
				await expect.poll(() => distinctPixels(canvas)).toBe(true);
				const frameWidth = await canvas.getAttribute('data-stage-width');
				if (viewport.width === 1440 || colorScheme === 'light') {
					await hero.screenshot({
						path: journeys.info().outputPath(`story-${viewport.width}-${colorScheme}.png`)
					});
					await storyShot(
						page,
						`story-2030-${viewport.width === 1440 ? 'desktop' : 'mobile'}-${colorScheme}`
					);
				}
				const firstMs = Number(
					await page.locator('html').getAttribute('data-story-first-playable-ms')
				);
				expect(firstMs).toBeGreaterThan(0);
				const cpuMs: number[] = [];

				let previousCount = 0;
				for (const [year, milestone] of [
					['1955', 'First settlement'],
					['1985', 'Crossing and expansion'],
					['2012', 'Riverside infill'],
					['2030', 'Handover']
				]) {
					const radio = years.getByRole('radio', { name: year, exact: true });
					const before = await canvas.getAttribute('data-stage-frames');
					await radio.click();
					await waitForStoryFrame(canvas, before);
					cpuMs.push(Number(await canvas.getAttribute('data-stage-frame-cpu-ms')));
					const count = Number(await canvas.getAttribute('data-stage-drawables'));
					expect(count).toBeGreaterThan(previousCount);
					previousCount = count;
					await expect(radio).toBeChecked();
					expect(await canvas.getAttribute('data-stage-width')).toBe(frameWidth);
					await expect(date).toHaveText(`${year} ${milestone}`);
					await date.scrollIntoViewIfNeeded();
					await expect(date).toBeInViewport({ ratio: 1 });
					await expect(canvas).toHaveAttribute(
						'aria-label',
						`River valley in ${year} · ${milestone}`
					);
					expect(await date.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
						true
					);
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
						viewport.width
					);
					await expect.poll(() => distinctPixels(canvas)).toBe(true);
				}
				await expect(page.locator('canvas')).toHaveCount(1);
				expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(
					true
				);
				await expect(page.getByText('Transformation of Tour Bois-le-Prêtre')).toHaveCount(0);
				const handoverImage = await canvas.screenshot();
				let earlierImage: Buffer | undefined;
				for (const [year, epoch] of [
					['6200 BCE', 'Upland valley'],
					['2800 BCE', 'Widening channel'],
					['750', 'Floodplain']
				]) {
					const prior = await canvas.getAttribute('data-stage-frames');
					await chooseStoryOption(page, 'Geological epoch', `${year} · ${epoch}`);
					await expect(date).toHaveText(`${year} ${epoch}`);
					await expect(years.getByRole('radio', { checked: true })).toHaveCount(0);
					await waitForStoryFrame(canvas, prior);
					cpuMs.push(Number(await canvas.getAttribute('data-stage-frame-cpu-ms')));
					const current = await canvas.screenshot();
					expect(current.equals(handoverImage)).toBe(false);
					if (earlierImage) expect(current.equals(earlierImage)).toBe(false);
					earlierImage = current;
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
						viewport.width
					);
					if (epoch === 'Widening channel')
						await storyShot(page, `story-epoch-${viewport.width}-${colorScheme}`);
				}
				console.log(
					'Story valley timings (ms)',
					JSON.stringify({
						width: viewport.width,
						colorScheme,
						adapter: await canvas.getAttribute('data-stage-adapter'),
						firstMs,
						cpuMs
					})
				);
				await years.getByRole('radio', { name: '2030' }).press('Home');
				await expect(years.getByRole('radio', { name: '1955' })).toBeFocused();
				await expect(date).toContainText('First settlement');
			}
		);
	}
}

journeys(
	'exposes only the delivered Story frames while geological batches are delayed',
	async ({ page }) => {
		await page.addInitScript(() => {
			const NativeWorker = window.Worker;
			window.Worker = class extends NativeWorker {
				constructor(url: string | URL, options?: WorkerOptions) {
					super(url, options);
					if (!String(url).includes('valley.worker')) return;
					let founding = true;
					const buffered: unknown[] = [];
					const hold = (event: MessageEvent) => {
						if (!event.isTrusted) return;
						if (founding) {
							founding = false;
							const batch = event.data as { checkpoint: { eventCount: number } };
							document.documentElement.dataset.storyFoundingCount = String(
								batch.checkpoint.eventCount
							);
							return;
						}
						event.stopImmediatePropagation();
						buffered.push(event.data);
						document.documentElement.dataset.storyBuffered = String(buffered.length);
					};
					this.addEventListener('message', hold);
					window.addEventListener('release-story-batch', () => {
						const batch = buffered.shift();
						if (batch === undefined) return;
						this.dispatchEvent(new MessageEvent('message', { data: batch }));
					});
				}
			};
		});

		await open(page, '/story');
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'Valley through time' });
		const date = hero.locator('.story-date');
		const slider = hero.getByRole('slider', { name: 'Scrub events' });
		const back = hero.getByRole('button', { name: 'Step backward' });
		const next = hero.getByRole('button', { name: 'Step forward' });
		const root = page.locator('html');
		const release = () =>
			page.evaluate(() => window.dispatchEvent(new Event('release-story-batch')));

		await expect(date).toHaveText('1955 First settlement');
		await expect
			.poll(async () => Number(await root.getAttribute('data-story-buffered')))
			.toBeGreaterThanOrEqual(2);
		const foundingCount = Number(await root.getAttribute('data-story-founding-count'));
		expect(foundingCount).toBeGreaterThan(1);
		await expect(slider).toHaveAttribute('aria-valuemax', String(foundingCount - 1));
		await expect(slider).toHaveAttribute('aria-valuenow', String(foundingCount - 1));
		await slider.press('Home');
		await expect(slider).toHaveAttribute('aria-valuenow', '0');
		await expect(slider).toHaveAttribute('aria-valuetext', '1955');
		await expect(back).toBeDisabled();
		await slider.press('End');
		await expect(date).toHaveText('1955 First settlement');
		await expect(next).toBeDisabled();

		await release();
		await expect(slider).toHaveAttribute('aria-valuemax', String(foundingCount));
		await expect(date).toHaveText('1955 First settlement');
		await slider.press('Home');
		await expect(canvas).toHaveAccessibleName('River valley in 750 · Floodplain');
		await next.click();
		await expect(slider).toHaveAttribute('aria-valuetext', '1955');
		await back.click();
		await expect(canvas).toHaveAccessibleName('River valley in 750 · Floodplain');
		await expect(slider).toHaveAttribute('aria-valuenow', '0');
		await expect(back).toBeDisabled();

		await release();
		await expect(slider).toHaveAttribute('aria-valuemax', String(foundingCount + 1));
		await expect(canvas).toHaveAccessibleName('River valley in 750 · Floodplain');
		await expect(slider).toHaveAttribute('aria-valuenow', '1');
		await slider.press('Home');
		await expect(canvas).toHaveAccessibleName('River valley in 2800 BCE · Widening channel');
		await expect(back).toBeDisabled();
	}
);

journeys('plays and dissects the generative story on one canvas', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		let frameRequests = 0;
		const request = window.requestAnimationFrame;
		window.requestAnimationFrame = (callback) => {
			frameRequests++;
			document.documentElement.dataset.storyFrameRequests = String(frameRequests);
			return request.call(window, callback);
		};
	});
	await open(page, '/story');
	const canvas = (await readyStages(page, 1)).first();
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Valley through time' });
	const slider = hero.getByRole('slider', { name: 'Scrub events' });
	const handover = hero.getByText(/^Sandbox handover/);
	await expect(handover).toBeVisible();
	await expect(hero.locator('.story-date')).toHaveText('2030 Handover');
	const before = await canvas.screenshot();

	const builds = await canvas.getAttribute('data-stage-builds');
	const drawableBuilds = await canvas.getAttribute('data-stage-drawable-builds');
	let frame = await canvas.getAttribute('data-stage-frames');
	await chooseStoryOption(page, 'Dissection', 'Explode');
	await waitForStoryFrame(canvas, frame);
	await expect(canvas).toHaveAttribute('data-stage-builds', builds ?? '');
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', drawableBuilds ?? '');
	const exploded = await canvas.screenshot();
	expect(exploded.equals(before)).toBe(false);

	frame = await canvas.getAttribute('data-stage-frames');
	await chooseStoryOption(page, 'Dissection', 'Section');
	await waitForStoryFrame(canvas, frame);
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', drawableBuilds ?? '');
	expect((await canvas.screenshot()).equals(exploded)).toBe(false);
	await storyShot(page, 'story-explode-section');
	await chooseStoryOption(page, 'Dissection', 'Transparency');
	await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
	await expect(hero.getByText('Water service visible')).toBeVisible();
	await storyShot(page, 'story-transparency');
	await chooseStoryOption(page, 'Dissection', 'Assembled');
	await expect(canvas).toHaveAttribute('data-stage-display', 'normal');
	await expect(hero.getByText('Water service visible')).toHaveCount(0);

	const max = Number(await slider.getAttribute('aria-valuemax'));
	await hero.getByRole('button', { name: 'Step backward' }).click();
	await expect(slider).toHaveAttribute('aria-valuenow', String(max - 1));
	await expect(handover).toHaveCount(0);
	await hero.getByRole('button', { name: 'Step forward' }).click();
	await expect(slider).toHaveAttribute('aria-valuenow', String(max));
	await expect(handover).toBeVisible();
	await expect(hero.locator('.story-date')).toHaveText('2030 Handover');
	expect((await canvas.screenshot()).equals(before)).toBe(true);
	await slider.press('Home');
	await expect(slider).toHaveAttribute('aria-valuenow', '0');
	await hero.getByRole('button', { name: 'Play', exact: true }).click();
	await expect
		.poll(async () => Number(await slider.getAttribute('aria-valuenow')))
		.toBeGreaterThan(0);
	await hero.getByRole('button', { name: 'Pause', exact: true }).click();
	const paused = await slider.getAttribute('aria-valuenow');
	const observeIdle = () =>
		page.evaluate(
			() =>
				new Promise<string | undefined>((resolve) => {
					setTimeout(() => resolve(document.documentElement.dataset.storyFrameRequests), 300);
				})
		);
	expect(await observeIdle()).toBe(await observeIdle());
	await expect(slider).toHaveAttribute('aria-valuenow', paused ?? '');
	await slider.press('End');
	await hero.getByRole('button', { name: 'Step backward' }).click();
	await hero.getByRole('button', { name: 'Play', exact: true }).click();
	await expect(slider).toHaveAttribute('aria-valuenow', String(max));
	await expect(hero.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();

	const seed = await hero.locator('.story-seed').textContent();
	await hero.getByRole('button', { name: 'New City' }).click();
	await expect(hero.locator('.story-seed')).not.toHaveText(seed ?? '');
	await expect(hero.locator('.story-date')).toHaveText('1955 First settlement');
	await hero.getByRole('radio', { name: '2030' }).click();
	await expect(handover).toBeVisible();
	expect((await canvas.screenshot()).equals(before)).toBe(false);
	await chooseStoryOption(page, 'Scale', 'Village');
	await chooseStoryOption(page, 'Scale', 'Metropolis');
	await chooseStoryOption(page, 'Plan family', 'Hex');
	await expect(handover).toBeVisible();
	await expect(slider).toHaveAttribute(
		'aria-valuenow',
		(await slider.getAttribute('aria-valuemax')) ?? ''
	);
	await expect(canvas).toHaveAttribute('aria-label', 'River valley in 2030 · Handover');
	await expect.poll(() => page.workers().length).toBe(0);
	await expect(page.locator('canvas')).toHaveCount(1);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
	await storyShot(page, 'story-new-city-metro');
});

journeys('streams the first playable story frame at every scale', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.addInitScript(() => {
		let measure = 'first';
		let since = 0;
		let before = '';
		function start(name: string) {
			measure = name;
			since = performance.now();
			before = document.querySelector<HTMLCanvasElement>('canvas')?.dataset.stageFrames ?? '';
			document.documentElement.removeAttribute('data-story-timing');
		}
		document.addEventListener(
			'click',
			(event) => {
				const target = event.target instanceof Element ? event.target : null;
				if (target?.closest('[role="option"]')) start('first');
				if (target?.closest('button[aria-label="Step backward"]')) start('step');
			},
			true
		);
		document.addEventListener(
			'keydown',
			(event) => {
				if (
					event.key === 'Home' &&
					event.target instanceof Element &&
					event.target.matches('[role="slider"]')
				)
					start('reverse');
			},
			true
		);
		new MutationObserver(() => {
			const canvas = document.querySelector<HTMLCanvasElement>('canvas');
			if (
				!measure ||
				!canvas ||
				canvas.dataset.stageFrames === before ||
				!Number(canvas.dataset.stageDrawables)
			)
				return;
			if (measure === 'first' && !canvas.getAttribute('aria-label')?.includes('1955')) return;
			document.documentElement.dataset.storyTiming =
				measure + ':' + (performance.now() - since).toFixed(1);
			measure = '';
		}).observe(document, {
			subtree: true,
			attributes: true,
			attributeFilter: ['data-stage-frames']
		});
	});

	await open(page, '/story');
	const canvas = (await readyStages(page, 1)).first();
	const root = page.locator('html');
	const city = page.getByRole('region', { name: 'Valley through time' });
	const handover = city.getByText(/^Sandbox handover/);
	const slider = city.getByRole('slider', { name: 'Scrub events' });

	async function timing(key: string) {
		await expect(root).toHaveAttribute('data-story-timing', new RegExp('^' + key + ':'));
		return Number((await root.getAttribute('data-story-timing'))?.split(':')[1]);
	}

	for (const scale of ['2030 Handover', 'Village', 'Metropolis']) {
		if (scale !== '2030 Handover') await chooseStoryOption(page, 'Scale', scale);
		const firstMs = await timing('first');
		await expect(handover).toBeVisible();
		const max = Number(await slider.getAttribute('aria-valuemax'));
		await expect(slider).toHaveAttribute('aria-valuenow', String(max));
		await expect(canvas).toHaveAttribute('aria-label', 'River valley in 2030 · Handover');
		const metrics = await canvas.evaluate((element) => {
			const { stageDrawables, stageFrameCpuMs } = (element as HTMLCanvasElement).dataset;
			return { drawables: Number(stageDrawables), frameCpuMs: Number(stageFrameCpuMs) };
		});
		const stepMs: number[] = [];
		const reverseMs: number[] = [];
		for (let sample = 0; sample < 3; sample++) {
			if (sample > 0) {
				const before = await canvas.getAttribute('data-stage-frames');
				await slider.press('End');
				await waitForStoryFrame(canvas, before);
			}
			await city.getByRole('button', { name: 'Step backward' }).click();
			stepMs.push(await timing('step'));
			await expect(slider).toHaveAttribute('aria-valuenow', String(max - 1));
			await slider.press('Home');
			reverseMs.push(await timing('reverse'));
			await expect(slider).toHaveAttribute('aria-valuenow', '0');
		}
		console.log(
			'Story timings (ms)',
			JSON.stringify({ scale, firstMs, ...metrics, stepMs, reverseMs })
		);
	}
});

for (const [width, colorScheme] of [
	[1440, 'light'],
	[390, 'dark']
] as const) {
	journeys(`renders the /architecture massing operators at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme });
		await open(page, width === 1440 ? '/architecture' : '/architecture?sheet=massing');
		const canvas = (await readyStages(page, 1)).first();
		if (width === 1440) await choose(page, 'Show', 'Massing operators');
		const hero = page.getByRole('region', { name: 'Massing operators' });
		await expectNoMeasurements(hero);
		await expect(canvas).toHaveAttribute('aria-label', 'Massing operators · Setback');
		const originalWidth = await canvas.getAttribute('data-stage-width');

		for (const variant of ['Baseline', 'Porosity', 'Setback + Porosity']) {
			await renderedChange(canvas, () => choose(page, 'Variant', variant));
			await expect(canvas).toHaveAttribute('aria-label', `Massing operators · ${variant}`);
			await expect(canvas).toHaveAttribute('data-stage-width', originalWidth ?? '');
		}

		await renderedChange(canvas, () => choose(page, 'Dissection', 'Explode'));
		const gap = hero.getByRole('slider', { name: 'Storey gap (m)' });
		await renderedChange(canvas, () => gap.press('End'));
		await expect(gap).toBeFocused();
		await renderedChange(canvas, () => choose(page, 'Dissection', 'Section'));
		await expect(gap).toHaveCount(0);
		const cut = hero.getByRole('slider', { name: 'Cut depth (%)' });
		await renderedChange(canvas, () => cut.press('ArrowRight'));
		await expect(cut).toHaveAttribute('aria-valuenow', '60');
		await choose(page, 'Fill', 'Transparency');
		await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
		await renderedChange(canvas, () => hero.getByRole('radio', { name: 'Plan' }).click());
		await expect.poll(() => distinctPixels(canvas)).toBe(true);
		await hero.screenshot({ path: journeys.info().outputPath('massing.png') });

		const trigger = hero.getByRole('combobox', { name: 'Variant' });
		await trigger.press('Enter');
		await expect(page.getByRole('listbox')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await choose(page, 'Show', 'One house');
		await expect(hero).toHaveCount(0);
		await expect(page.getByRole('slider', { name: 'Height', exact: false })).toBeVisible();
	});

	journeys(`renders the /architecture construction sheets at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme });
		await open(page, '/architecture?sheet=house');
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
		for (const [label, sheet] of [
			['Face docking', 'docking'],
			['Supported frame', 'frame'],
			['Elevated tubes', 'tubes'],
			['Spanned envelope', 'envelope']
		]) {
			await renderedChange(canvas, () => choose(page, 'Show', label));
			await expect.poll(() => new URL(page.url()).searchParams.get('sheet')).toBe(sheet);
			const hero = page.getByRole('region', { name: label, exact: true });
			await expectNoMeasurements(hero);
			await expect(canvas).toHaveAttribute('aria-label', label);
			await expect.poll(() => distinctPixels(canvas)).toBe(true);
			expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			if (sheet === 'tubes') {
				await renderedChange(canvas, () => choose(page, 'Fill', 'Transparency'));
				await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
			}
			if (sheet === 'envelope') {
				await renderedChange(canvas, () => choose(page, 'Membrane sag', 'Zero sag'));
				await renderedChange(canvas, () => choose(page, 'Membrane sag', 'Deeper sag'));
			}
			await hero.screenshot({ path: journeys.info().outputPath(`${sheet}.png`) });
		}
		await expect(page.getByRole('link', { name: 'face docking study' })).toHaveAttribute(
			'href',
			'/architecture/dock-study'
		);
		await expect(page.getByRole('link', { name: 'structure study' })).toHaveAttribute(
			'href',
			'/architecture/structure'
		);
	});
}

async function expectNoMeasurements(hero: Locator) {
	const visible = hero
		.getByRole('term')
		.or(hero.getByRole('definition'))
		.or(hero.locator('dl, data').filter({ visible: true }));
	await expect(visible).toHaveCount(0);
}

async function choose(page: Page, control: string, option: string) {
	const trigger = page.getByRole('combobox', { name: control, exact: true });
	await trigger.click();
	await page.getByRole('option', { name: option, exact: true }).click();
	await expect(trigger).toHaveText(option);
}

const unobstructedCanvas = {
	style: '.demo-shell:fullscreen > .sidebar { visibility: hidden !important; }'
};

async function renderedChange(canvas: Locator, change: () => Promise<void>) {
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

journeys('restarts the City growth example with its original seed', async ({ page }) => {
	await open(page, '/city?seed=42');
	const canvas = (await readyStages(page, 1)).first();
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const status = hero.getByRole('status').filter({ hasText: /holdings.*events/ });

	await page.getByRole('button', { name: 'Run growth example' }).click();
	await expect(status).toContainText('Complete', { timeout: 35_000 });
	const first = await canvas.screenshot({ animations: 'disabled' });

	await hero.getByRole('button', { name: 'Restart', exact: true }).click();
	await expect(hero.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
	await expect(status).toContainText('Complete', { timeout: 35_000 });
	await expect
		.poll(async () => (await canvas.screenshot({ animations: 'disabled' })).equals(first))
		.toBe(true);
});

for (const width of [390, 1440]) {
	journeys(`streams and restarts City growth at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
		await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' });
		await page.addInitScript(() => {
			const root = () => document.documentElement;
			const pending = new Set<number>();
			const request = window.requestAnimationFrame.bind(window);
			const cancel = window.cancelAnimationFrame.bind(window);
			window.requestAnimationFrame = (callback) => {
				const id = request((time) => {
					pending.delete(id);
					if (root()) root().dataset.growthPending = String(pending.size);
					callback(time);
				});
				pending.add(id);
				if (root()) root().dataset.growthPending = String(pending.size);
				return id;
			};
			window.cancelAnimationFrame = (id) => {
				pending.delete(id);
				if (root()) root().dataset.growthPending = String(pending.size);
				cancel(id);
			};
			// Hold the first run's expansion batches after the founding frame.
			const NativeWorker = window.Worker;
			let delayFirstRun = true;
			window.Worker = class extends NativeWorker {
				constructor(url: string | URL, options?: WorkerOptions) {
					super(url, options);
					if (!delayFirstRun || !String(url).includes('growth.worker')) return;
					delayFirstRun = false;
					let founding = true;
					const buffered: unknown[] = [];
					const hold = (event: MessageEvent) => {
						if (founding) {
							founding = false;
							return;
						}
						event.stopImmediatePropagation();
						buffered.push(event.data);
						root().dataset.growthBuffered = 'true';
					};
					this.addEventListener('message', hold);
					window.addEventListener(
						'release-city-growth',
						() => {
							this.removeEventListener('message', hold);
							for (const data of buffered)
								this.dispatchEvent(new MessageEvent('message', { data }));
						},
						{ once: true }
					);
				}
			};

			let clicked: number | undefined;
			document.addEventListener(
				'click',
				(event) => {
					const button = event.target instanceof Element && event.target.closest('button');
					if (
						!button ||
						!['Grow city', 'Restart', 'Run growth example'].includes(
							button.textContent?.trim() ?? ''
						)
					)
						return;
					clicked = performance.now();
					delete root().dataset.growthFirstMs;
				},
				true
			);
			new MutationObserver((mutations) => {
				for (const { target } of mutations) {
					if (
						clicked === undefined ||
						!(target instanceof HTMLCanvasElement) ||
						!target.getAttribute('aria-label')?.startsWith('City growth in ')
					)
						continue;
					root().dataset.growthFirstMs = (performance.now() - clicked).toFixed(1);
					clicked = undefined;
				}
			}).observe(document, {
				subtree: true,
				attributes: true,
				attributeFilter: ['data-stage-frames']
			});
		});

		await open(page, '/city');
		const root = page.locator('html');
		const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		const timing = async () => {
			await expect(root).toHaveAttribute('data-growth-first-ms', /^\d/);
			return Number(await root.getAttribute('data-growth-first-ms'));
		};
		const samples: number[] = [];
		const status = hero.getByRole('status').filter({ hasText: /holdings.*events/ });
		await hero.getByRole('button', { name: 'Grow city', exact: true }).click();
		await timing();
		await expect(root).toHaveAttribute('data-growth-buffered', 'true');
		await expect(root).toHaveAttribute('data-growth-pending', '0');
		const founding = await status.textContent();
		await page.evaluate(() => window.dispatchEvent(new Event('release-city-growth')));
		await expect(status).not.toHaveText(founding ?? '');

		for (let attempt = 0; attempt < 6; attempt++) {
			await hero.getByRole('button', { name: 'Restart', exact: true }).click();
			const elapsed = await timing();
			if (attempt > 0) samples.push(elapsed);
		}
		await hero.getByRole('button', { name: 'Pause', exact: true }).click();
		await expect(hero.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
		const paused = await status.textContent();
		await expect(root).toHaveAttribute('data-growth-pending', '0');
		await expect(status).toHaveText(paused ?? '');
		await hero.getByRole('button', { name: 'Resume', exact: true }).click();
		const cpuMs: number[] = [];
		for (let sample = 0; sample < 5; sample++) {
			const prior = await canvas.getAttribute('data-stage-frames');
			await waitForStoryFrame(canvas, prior);
			cpuMs.push(Number(await canvas.getAttribute('data-stage-frame-cpu-ms')));
		}
		await expect(status).toContainText('Complete', { timeout: 35_000 });
		await expect(root).toHaveAttribute('data-growth-pending', '0');
		await expect
			.poll(() => page.workers().filter((worker) => worker.url().includes('growth')).length)
			.toBe(0);
		expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
		await expect.poll(() => distinctPixels(canvas)).toBe(true);
		console.log(
			'City growth timings (ms)',
			JSON.stringify({
				width,
				adapter: await canvas.getAttribute('data-stage-adapter'),
				samples,
				cpuMs
			})
		);
		await storyShot(page, `city-growth-${width}`);

		const table = page.getByRole('table').filter({ hasText: 'City size' });
		await expect(table.getByRole('row')).toHaveCount(14);
		await expect(table.getByRole('rowheader', { name: /sinuosity/ })).toBeVisible();
		const source = page.getByRole('region', { name: 'City growth TypeScript example' });
		await source.scrollIntoViewIfNeeded();
		await expect(source).toContainText('advanceCityGrowth');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		if (storyReview)
			await page.getByRole('region', { name: 'City parameters' }).screenshot({
				path: storyReviewDir + '/city-reference-' + width + '.png',
				style: '.site-header { visibility: hidden; }'
			});
		await page.getByRole('button', { name: 'Run growth example' }).click();
		await timing();
		await hero.getByRole('button', { name: 'Show study' }).click();
		await expect(canvas).not.toHaveAttribute('aria-label', /^City growth in /);
		await expect(hero.getByRole('button', { name: 'Grow city', exact: true })).toBeFocused();
		await storyShot(page, `city-study-${width}`);
	});
}

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(`docks modules at ${viewport.width}px in ${colorScheme} mode`, async ({ page }) => {
			await page.setViewportSize(viewport);
			await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
			await open(page, '/architecture/dock-study');
			const canvas = (await readyStages(page, 1)).first();
			const original = await canvas.elementHandle();
			await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
			const study = page.getByRole('region', { name: 'Face docking study' });
			await expectNoMeasurements(study);
			const model = study.getByRole('combobox', { name: 'Lattice model' });
			await model.focus();
			await model.press('Enter');
			await expect(page.getByRole('listbox', { name: 'Lattice model' })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(model).toBeFocused();

			async function studyFrame(name: string) {
				await expect.poll(() => distinctPixels(canvas)).toBe(true);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
					viewport.width
				);
				await study.screenshot({ path: journeys.info().outputPath(`${name}.png`) });
			}

			await expect(canvas).toHaveAttribute(
				'aria-label',
				'Prism lattice with face-docked modules · Assembled'
			);
			await studyFrame('prism');
			for (const family of ['Antiprism', 'Diagrid', 'Tree']) {
				await renderedChange(canvas, () => choose(page, 'Lattice model', family));
				await expect(canvas).toHaveAttribute(
					'aria-label',
					`${family} lattice with face-docked modules · Assembled`
				);
				await studyFrame(family.toLowerCase());
			}
			for (const view of ['Section', 'Transparency', 'Assembled']) {
				await renderedChange(canvas, () => choose(page, 'Dissection', view));
				await expect(canvas).toHaveAttribute(
					'aria-label',
					`Tree lattice with face-docked modules · ${view}`
				);
				await studyFrame(view.toLowerCase());
			}
			await expect(page.locator('canvas')).toHaveCount(1);
			expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);

			await renderedChange(canvas, () => choose(page, 'Lattice model', 'Diagrid'));
			await renderedChange(canvas, () => choose(page, 'Dissection', 'Section'));
			const params = new URL(page.url()).searchParams;
			expect(params.get('lattice')).toBe('diagrid');
			expect(params.get('view')).toBe('section');
			await page.reload();
			const reloaded = (await readyStages(page, 1)).first();
			await expect(reloaded).toHaveAttribute(
				'aria-label',
				'Diagrid lattice with face-docked modules · Section'
			);
			await expect(page.getByRole('combobox', { name: 'Lattice model' })).toContainText('Diagrid');
			await expect(page.getByRole('combobox', { name: 'Dissection' })).toContainText('Section');
		});
	}
}

// The Supply hero is the motion system's showcase on the base city (#181, #182). Only a browser
// shows that the day plays on the stage's own frame loop, that pausing leaves no frame request
// behind, that scrubbing redraws the paused city and that the layers restyle one canvas.
for (const width of [1440, 390]) {
	journeys(`plays, pauses and scrubs the /supply day at ${width}px`, async ({ page }) => {
		journeys.setTimeout(150_000);
		await page.setViewportSize({ width, height: 900 });
		await open(page, '/supply');
		const hero = page.getByRole('region', { name: 'A day of water and power' });
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		await expect(canvas).toHaveAccessibleName(/^A city of (1\d|2\d|30) houses over one day/);
		await expectNoMeasurements(hero);
		const day = hero.getByRole('group', { name: 'Day of supply' });
		const scrubber = day.getByRole('slider', { name: 'Seconds' });

		// The day starts by itself and advances the frame count while it plays.
		const pause = day.getByRole('button', { name: 'Pause' });
		await expect(pause).toBeVisible();
		const playing = Number(await canvas.getAttribute('data-stage-frames'));
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
			.toBeGreaterThan(playing);
		await pause.click();
		const play = day.getByRole('button', { name: 'Play' });
		await expect(play).toBeVisible();
		await expectStageRests(page, canvas);

		// Paused, the scrubber alone moves the city: from the dry morning into the rain.
		await scrubber.focus();
		await page.keyboard.press('Home');
		await expect(scrubber).toHaveAttribute('aria-valuetext', '0.00 s');
		const track = day.locator('.control-slider');
		const { width: trackWidth, height: trackHeight } = (await track.boundingBox()) ?? {
			width: 0,
			height: 0
		};
		await renderedChange(canvas, () =>
			track.click({ position: { x: trackWidth * 0.25, y: trackHeight / 2 } })
		);
		await expect(scrubber).not.toHaveAttribute('aria-valuetext', '0.00 s');
		await expectStageRests(page, canvas);
		for (const theme of ['Light', 'Dark']) {
			await page.getByRole('radio', { name: theme, exact: true }).click();
			await expect(canvas).toHaveAttribute('data-stage-theme', theme.toLowerCase());
			await hero.screenshot({
				path: journeys.info().outputPath(`supply-${width}-${theme.toLowerCase()}.png`)
			});
		}
		await page.getByRole('radio', { name: 'Light', exact: true }).click();

		const systems = hero.getByRole('radiogroup', { name: 'Systems' });
		const pausedTime = await scrubber.getAttribute('aria-valuetext');
		const builds = await canvas.getAttribute('data-stage-drawable-builds');
		const center = await canvas.getAttribute('data-stage-center');
		await renderedChange(canvas, () => systems.getByRole('radio', { name: 'Water' }).click());
		await expect(day.locator('.transport-lane')).toHaveCount(4);
		await renderedChange(canvas, () => systems.getByRole('radio', { name: 'Power' }).click());
		await expect(day.locator('.transport-lane')).toHaveCount(2);
		// Layer changes keep the same clock, camera and meshes.
		await expect(play).toBeVisible();
		await renderedChange(canvas, () => systems.getByRole('radio', { name: 'Both' }).click());
		await expect(scrubber).toHaveAttribute(
			'aria-valuetext',
			required(pausedTime, 'paused supply time')
		);
		await expect(canvas).toHaveAttribute(
			'data-stage-drawable-builds',
			required(builds, 'supply geometry builds')
		);
		await expect(canvas).toHaveAttribute(
			'data-stage-center',
			required(center, 'supply stage center')
		);
		const houses = hero.getByRole('radiogroup', { name: 'Houses' });
		await renderedChange(canvas, () => houses.getByRole('radio', { name: 'Solid' }).click());
		await hero.screenshot({ path: journeys.info().outputPath(`supply-${width}-solid.png`) });
		await renderedChange(canvas, () => houses.getByRole('radio', { name: 'Glass' }).click());
		await renderedChange(canvas, () =>
			hero.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Plan' }).click()
		);
		await hero.screenshot({ path: journeys.info().outputPath(`supply-${width}-plan.png`) });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

		if (width === 1440) {
			const fullscreen = hero.getByRole('button', { name: 'Enter fullscreen' });
			await fullscreen.click();
			await expect(hero.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
			await expect(scrubber).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(fullscreen).toBeFocused();
		}

		await play.click();
		await expect(pause).toBeVisible();
		const resumed = Number(await canvas.getAttribute('data-stage-frames'));
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
			.toBeGreaterThan(resumed);
		await expect(page.locator('.chapter-hero canvas')).toHaveCount(1);
		expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	});
}

journeys('rests the /supply day on its still under reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page, '/supply');
	const hero = page.getByRole('region', { name: 'A day of water and power' });
	const canvas = (await readyStages(page, 1)).first();
	const day = hero.getByRole('group', { name: 'Day of supply' });
	await expect(day.getByRole('button', { name: 'Play' })).toBeVisible();
	await expect(day.getByRole('status')).toContainText('Motion is reduced on this device');
	await expect.poll(() => distinctPixels(canvas)).toBe(true);
	await expectStageRests(page, canvas);
});

journeys.describe('before scene hydration', () => {
	journeys.use({ javaScriptEnabled: false });

	journeys('serves the seeded Paths and Supply chapter controls', async ({ page }) => {
		const origin = required(process.env.CITY_BROWSER_URL, 'preview URL');
		const paths = await page.goto(new URL('/paths?seed=42&view=plan', origin).href);
		expect(paths?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paths and transport');
		await expect(page.getByRole('combobox', { name: 'Focus' })).toHaveText('Plan and crossings');
		await expect(
			page.locator('.chapter-notes').getByRole('link', { name: 'City', exact: true })
		).toHaveAttribute('href', /\/city\?seed=42$/);
		await expect(page.locator('.demo-stage .frame')).toHaveAttribute('aria-hidden', 'true');

		const supply = await page.goto(new URL('/supply?seed=42', origin).href);
		expect(supply?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Supply');
		const day = page.getByRole('group', { name: 'Day of supply' });
		await expect(day.getByRole('slider', { name: 'Seconds' })).toHaveAttribute(
			'aria-valuetext',
			'5.75 s'
		);
		await expect(day.getByText('Planted roofs')).toBeVisible();
		await expect(
			page.locator('.chapter-notes').getByRole('link', { name: 'Paths', exact: true })
		).toHaveAttribute('href', /\/paths\?seed=42$/);
		await expect(page.locator('.demo-stage .frame')).toHaveAttribute('aria-hidden', 'true');
	});
});

journeys('carries a selected city seed through Supply, Paths and City', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page, '/supply?seed=42');
	await readyStages(page, 1);
	const notes = page.locator('.chapter-notes');
	await notes.getByRole('link', { name: 'Paths', exact: true }).click();
	await expect(page).toHaveURL(/\/paths\?seed=42$/);
	await readyStages(page, 1);
	await notes.getByRole('link', { name: 'City', exact: true }).click();
	await expect(page).toHaveURL(/\/city\?seed=42$/);
	await readyStages(page, 1);
	const supply = page.locator('.site-chapters').getByRole('link', { name: 'Supply', exact: true });
	await expect(supply).toHaveAttribute('href', '/supply?seed=42');
	await page.getByRole('button', { name: 'New city', exact: true }).click();
	await expect(page).not.toHaveURL(/\/city\?seed=42$/);
	await expect(page).toHaveURL(/\/city\?seed=\d+$/);
	const seed = new URL(page.url()).searchParams.get('seed');
	await expect(supply).toHaveAttribute('href', `/supply?seed=${seed}`);
	const destination = new URL(`/supply?seed=${seed}`, page.url()).href;
	await supply.click();
	await expect(page).toHaveURL(destination);
	await readyStages(page, 1);
});

journeys(
	'keeps requested play and viewport visibility when Supply changes city',
	async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, '/supply');
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'A day of water and power' });
		const day = hero.getByRole('group', { name: 'Day of supply' });
		const scrubber = day.getByRole('slider', { name: 'Seconds' });
		await day.getByRole('button', { name: 'Play' }).click();
		await page
			.locator('.chapter-notes')
			.getByRole('link', { name: /one façade bay/ })
			.scrollIntoViewIfNeeded();
		await expect(canvas).not.toBeInViewport();
		await expectStageRests(page, canvas);
		const time = await scrubber.getAttribute('aria-valuetext');
		await hero
			.getByRole('button', { name: 'New city' })
			.evaluate((button: HTMLButtonElement) => button.click());
		await expect(page).toHaveURL(/\/supply\?seed=\d+$/);
		await expect(day.getByRole('button', { name: 'Pause' })).toBeVisible();
		await expectStageRests(page, canvas);
		await expect(scrubber).toHaveAttribute('aria-valuetext', required(time, 'supply time'));
		await canvas.scrollIntoViewIfNeeded();
		await expect(scrubber).not.toHaveAttribute('aria-valuetext', required(time, 'supply time'));
	}
);

for (const width of [1440, 390]) {
	journeys(`tracks supply component reuse at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await open(page, '/supply/reuse');
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		const hero = page.getByRole('region', { name: 'Component reuse chain' });
		await expect(hero.getByRole('combobox', { name: 'Reuse step' })).toHaveText('Deconstruction');
		await expect(canvas).toHaveAccessibleName(/Deconstruction$/);
		await expectNoMeasurements(hero);
		for (const [step, condition] of [
			['Storage', 'Inspected · Tagged in the depot'],
			['Roadless transport', 'Secured in a rail cradle'],
			['Reinstallation', 'Seated · Flanges joined'],
			['Rejected', 'Fractured joint · Unsuitable for reinstallation · Raw material recovery']
		]) {
			await renderedChange(canvas, () => choose(page, 'Reuse step', step));
			const component =
				step === 'Rejected' ? 'component/bay-09 · 1,380 kg' : 'component/bay-04 · 1,420 kg';
			await expect(canvas).toHaveAccessibleName(
				`Precast façade bay · ${component} · ${condition} · ${step}`
			);
			expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
		}
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await hero.screenshot({ path: journeys.info().outputPath('reuse.png') });
		await expect(
			page.getByRole('link', { name: 'Back to water and power in the city' })
		).toHaveAttribute('href', '/supply');
	});
}

/** The hero's stage. The explainers below it keep canvases of their own: three stills and,
 * while they are in reach, one shared stage. */
const heroCanvas = '.chapter-hero canvas';

async function expectStageIdle(page: Page, canvas: Locator) {
	const framesAtIdle = Number(await canvas.getAttribute('data-stage-frames'));
	const idleRafs = await page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				const original = window.requestAnimationFrame.bind(window);
				let scheduled = 0;
				window.requestAnimationFrame = (callback) => {
					scheduled++;
					return original(callback);
				};
				window.setTimeout(() => {
					window.requestAnimationFrame = original;
					resolve(scheduled);
				}, 200);
			})
	);
	expect(idleRafs).toBe(0);
	expect(Number(await canvas.getAttribute('data-stage-frames'))).toBe(framesAtIdle);
}

/** A paused motion stage may still present frames it had already requested, slowly on a
 * software renderer. It must then come to rest and schedule nothing more. */
async function expectStageRests(page: Page, canvas: Locator) {
	await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
}

async function expectLandscapeFrame(page: Page) {
	await expect(page.locator('.chapter-hero canvas')).toHaveAttribute(
		'data-stage-drawables',
		/^[1-9]/
	);
}

async function openLandscape(page: Page) {
	await open(page, '/landscape');
	await expectLandscapeFrame(page);
}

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
	await openLandscape(page);
	await expectNoMeasurements(page.locator('.demo-shell'));
	const canvas = (await readyStages(page, 1)).first();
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

// Changing the camera must render without rebuilding geometry (R07).
journeys('switches landscape camera without rebuilding drawables', async ({ page }) => {
	const readJobs = await trackTerrainJobs(page);
	await openLandscape(page);
	const canvas = (await readyStages(page, 1)).first();
	const builds = await canvas.getAttribute('data-stage-drawable-builds');
	expect(Number(builds)).toBeGreaterThan(0);
	const view = page.getByRole('radiogroup', { name: 'View' });
	const jobs = await readJobs();
	expect(jobs).toBe(1);
	for (const [name, value] of [
		['Plan', 'plan'],
		['Iso', 'iso']
	] as const) {
		const option = view.getByRole('radio', { name, exact: true });
		await option.click();
		await expect(option).toBeChecked();
		await expect(canvas).toHaveAttribute('data-stage-view', value);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
	}
	const frames = Number(await canvas.getAttribute('data-stage-frames'));
	await page.setViewportSize({ width: 1200, height: 800 });
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frames);
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
	expect(await readJobs()).toBe(jobs);
});

async function cameraState(canvas: Locator) {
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

async function expectCameraReset(hero: Locator, canvas: Locator) {
	const reset = hero.getByRole('button', { name: 'Reset view' });
	await expect(reset).toBeEnabled();
	const initial = await cameraState(canvas);
	await canvas.press('Equal');
	await expect.poll(async () => (await cameraState(canvas)).width).toBeLessThan(initial.width);
	await reset.click();
	await expect.poll(() => cameraState(canvas)).toEqual(initial);
}

async function canvasCenter(canvas: Locator) {
	await canvas.scrollIntoViewIfNeeded();
	const box = await canvas.boundingBox();
	if (!box) throw new Error('The canvas needs a layout box');
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function mouseDrag(page: Page, canvas: Locator, button: 'left' | 'right' = 'left') {
	const { x, y } = await canvasCenter(canvas);
	await page.mouse.move(x, y);
	await page.mouse.down({ button });
	await page.mouse.move(x + 54, y - 25, { steps: 4 });
	await page.mouse.up({ button });
}

journeys(
	'navigates the desktop landscape camera without model work or idle frames (#168)',
	async ({ page }) => {
		const readJobs = await trackTerrainJobs(page);
		await openLandscape(page);
		const canvas = (await readyStages(page, 1)).first();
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
		await expectStageIdle(page, canvas);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
		expect(await readJobs()).toBe(jobs);
	}
);

journeys.describe('390px touch camera (#168)', () => {
	journeys.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

	journeys('scrolls the page and orbits and pinches in sandbox Select', async ({ page }) => {
		await open(page, '/sandbox');
		const canvas = (await readyStages(page, 1)).first();
		await expect(canvas).toHaveAttribute('data-stage-drawables', /^[1-9]/);
		await page.getByRole('radio', { name: 'Select', exact: true }).tap();
		const controls = page.getByRole('button', { name: 'Reset view' });
		const cdp = await page.context().newCDPSession(page);
		const gesture = async (...paths: { x: number; y: number }[][]) => {
			for (const [index, touchPoints] of paths.entries()) {
				await cdp.send('Input.dispatchTouchEvent', {
					type: index === 0 ? 'touchStart' : 'touchMove',
					touchPoints
				});
			}
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		};
		let { x, y } = await canvasCenter(canvas);
		const initial = await cameraState(canvas);
		const scroll = await page.evaluate(() => scrollY);
		await gesture([{ x, y }], [{ x, y: y - 35 }], [{ x, y: y - 95 }], [{ x, y: y - 150 }]);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll);
		expect(await cameraState(canvas)).toEqual(initial);

		({ x, y } = await canvasCenter(canvas));
		await gesture([{ x, y }], [{ x: x + 24, y }], [{ x: x + 70, y }]);
		await expect
			.poll(async () => (await cameraState(canvas)).direction)
			.not.toBe(initial.direction);
		const orbit = await cameraState(canvas);
		expect(orbit.center).toBe(initial.center);
		expect(orbit.width).toBe(initial.width);

		await gesture(
			[
				{ x: x - 30, y },
				{ x: x + 30, y }
			],
			[
				{ x: x - 45, y },
				{ x: x + 75, y }
			],
			[
				{ x: x - 50, y },
				{ x: x + 90, y }
			]
		);
		await expect.poll(async () => (await cameraState(canvas)).width).toBeLessThan(orbit.width);
		const pinched = await cameraState(canvas);
		expect(pinched.center).not.toBe(orbit.center);
		expect(pinched.direction).toBe(orbit.direction);
		await expect(page.getByRole('status')).not.toContainText('Nothing to select here.');
		await page.touchscreen.tap(x, y);
		await expect(page.getByRole('status')).toContainText('Nothing to select here.');
		await controls.tap();
		await expect.poll(() => cameraState(canvas)).toEqual(initial);
		await canvas.screenshot({ path: journeys.info().outputPath('sandbox-touch-390.png') });
	});
});

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(`lays out the landscape hero and inspector at ${viewport.width}px`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await openLandscape(page);
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'River valley' });
		await expect(hero).toHaveCSS('touch-action', 'auto');
		await expect(canvas).toHaveCSS('touch-action', 'auto');
		await expect(canvas).toBeInViewport({ ratio: 1 });
		const sidebar = hero.getByRole('complementary', { name: 'River valley controls' });
		await expect(sidebar.getByRole('button', { name: 'Enter fullscreen' })).toBeInViewport({
			ratio: 1
		});
		// One sidebar holds every control; nothing floats over the canvas.
		for (const name of ['Plan', 'Iso'])
			await expect(sidebar.getByRole('radio', { name })).toBeVisible();
		for (const name of ['Reset view', 'New terrain'])
			await expect(sidebar.getByRole('button', { name })).toBeVisible();
		await expect(sidebar.getByRole('combobox', { name: 'Preset' })).toBeVisible();
		await expect(hero.locator('.stage-view button')).toHaveCount(0);
		await expectNoMeasurements(hero);
		const inspector = sidebar;
		for (const name of ['Meander', 'Relief', 'Runoff']) {
			await expect(inspector.getByRole('slider', { name: `${name} (ratio)` })).toBeVisible();
		}
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
		if (viewport.width < 500) {
			await page.getByRole('radio', { name: 'Dark' }).click();
			await expect(canvas).toHaveAttribute('data-stage-theme', 'dark');
		}
		await hero.screenshot({ path: journeys.info().outputPath(`landscape-${viewport.width}.png`) });

		await hero.getByRole('button', { name: 'Code', exact: true }).click();
		const source = hero.getByRole('region', { name: 'Preset source' });
		await expect(source.locator('.cm-content')).toBeAttached();
		await expect(source.getByRole('navigation', { name: 'Code sections' })).toBeInViewport();
		if (viewport.width > 720) await expect(canvas).toBeInViewport({ ratio: 1 });
		const stageBox = await canvas.boundingBox();
		const sourceBox = await source.boundingBox();
		if (!stageBox || !sourceBox) throw new Error('The stage and editor need layout boxes');
		// Desktop keeps the editor beside the stage; phones stack it under the stage.
		if (viewport.width > 720)
			expect(sourceBox.x).toBeGreaterThanOrEqual(stageBox.x + stageBox.width);
		else expect(sourceBox.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
		await hero.screenshot({
			path: journeys.info().outputPath(`landscape-code-${viewport.width}.png`)
		});
	});
}

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(
		`keeps the slim header sticky over interface controls at ${viewport.width}px`,
		async ({ page }) => {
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
				await page.screenshot({
					path: journeys.info().outputPath(`interface-${name.toLowerCase()}-${viewport.width}.png`)
				});
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
		}
	);
}

journeys('keeps the landscape stage and controls through fullscreen and exit', async ({ page }) => {
	await openLandscape(page);
	const canvas = (await readyStages(page, 1)).first();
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
	await page.screenshot({ path: journeys.info().outputPath('landscape-fullscreen-1366.png') });
	const hide = page.getByRole('button', { name: 'Hide controls' });
	await hide.click();
	await expect(plan).toBeHidden();
	await page.getByRole('button', { name: 'Show controls' }).click();
	await expect(plan).toBeVisible();
	// Let the sidebar's own presence frames settle before measuring the stage at rest.
	await page.waitForTimeout(300);
	await expectStageIdle(page, canvas);
	await plan.click();
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	previousFrame = Number(await canvas.getAttribute('data-stage-frames'));
	await exit.click();
	await expect(enter).toBeFocused();
	await expectSameStage(false, previousFrame);
	await expectStageIdle(page, canvas);

	await page.setViewportSize({ width: 390, height: 844 });
	previousFrame = Number(await canvas.getAttribute('data-stage-frames'));
	await enter.click();
	await expect(exit).toBeVisible();
	await expectSameStage(true, previousFrame);
	await expect(page.locator('.demo-shell:fullscreen > .sidebar')).toBeInViewport();
	await page.screenshot({ path: journeys.info().outputPath('landscape-fullscreen-390.png') });
	await plan.focus();
	previousFrame = Number(await canvas.getAttribute('data-stage-frames'));
	await page.keyboard.press('Escape');
	await expect(enter).toBeFocused();
	await expectSameStage(false, previousFrame);
	await expect(plan).toBeChecked();
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	await expectStageIdle(page, canvas);
});

journeys(
	'switches landscape presets and updates the scene from live TypeScript',
	async ({ page }) => {
		const requested: string[] = [];
		const workers: string[] = [];
		page.on('request', (request) => requested.push(request.url()));
		page.on('worker', (worker) => workers.push(worker.url()));
		await openLandscape(page);
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'River valley' });
		const preset = hero.getByRole('combobox', { name: 'Preset' });
		const manifest = JSON.parse(
			await readFile(
				new URL('../../.svelte-kit/output/client/.vite/manifest.json', import.meta.url),
				'utf8'
			)
		) as Record<string, { file: string }>;
		const editorAsset = manifest['src/lib/ui/code-editor/editor.ts'].file;
		const clientAsset = manifest['src/routes/_inspector/code-client.ts'].file;
		const fetched = (asset: string) =>
			requested.some((url) => new URL(url).pathname.endsWith('/' + asset));
		const demoWorkers = () => workers.filter((url) => /\/demo\.worker[.-]/.test(url));

		await expect(preset).toHaveText('Valley overview');
		await expectNoMeasurements(hero);
		for (const attribute of ['data-draw-ms', 'data-encode-ms', 'data-triangles']) {
			await expect(hero).toHaveAttribute(attribute, /^\d/);
		}
		const reference = page.getByRole('table', { name: 'Landscape API parameters' });
		for (const name of ['seed', 'sinuosity', 'relief', 'runoff', 'view']) {
			await expect(reference.getByRole('rowheader', { name, exact: true })).toBeVisible();
		}

		await choose(page, 'Preset', 'River meander');
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await expect(canvas).toHaveAttribute('data-stage-drawables', '1');
		expect(await distinctPixels(canvas)).toBe(true);
		await choose(page, 'Preset', 'Relief and contours');
		await expect(canvas).toHaveAttribute('data-stage-view', 'iso');
		await expect(canvas).toHaveAttribute('data-stage-drawables', '5');
		await renderedChange(canvas, () => choose(page, 'Preset', 'Tributary and side-lake'));
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await expect(hero.getByText('Seed 42', { exact: true })).toBeVisible();
		await expect(hero.getByRole('slider', { name: 'Relief (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1'
		);
		expect(fetched(editorAsset)).toBe(false);
		expect(fetched(clientAsset)).toBe(false);
		expect(requested.some((url) => /\/code\.worker[.-]/.test(url))).toBe(false);
		expect(demoWorkers()).toHaveLength(1);
		await expect(hero.locator('.cm-editor')).toHaveCount(0);

		const builds = Number(await canvas.getAttribute('data-stage-drawable-builds'));
		// Opening and closing the Code section stands in for the former panel tabs.
		const codeTab = hero.getByRole('button', { name: 'Code', exact: true });
		const inspectorTab = codeTab;
		await expect(codeTab).toHaveAttribute('aria-expanded', 'false');
		await codeTab.click();
		const source = hero.getByRole('region', { name: 'Preset source' });
		const content = source.locator('.cm-content');
		await expect(content).toBeVisible();
		await expect(content).toContainText('Tributary and side-lake');
		expect(fetched(editorAsset)).toBe(true);
		expect(fetched(clientAsset)).toBe(false);
		expect(demoWorkers()).toHaveLength(1);
		const original = await readFile(
			new URL('../../src/routes/landscape/presets/4-side-lake.ts', import.meta.url),
			'utf8'
		);
		await content.fill(
			original.replace(
				'...valleyParams,',
				'...valleyParams,\n\trunoff: { ...valleyParams.runoff, default: 1.5 },'
			)
		);
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-drawable-builds')))
			.toBeGreaterThan(builds);
		expect(demoWorkers()).toHaveLength(2);
		expect(fetched(clientAsset)).toBe(false);
		await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
		await expect(hero.locator('canvas')).toHaveCount(1);
		// The stage keeps its place and the sidebar holds the editor beside it.
		const stageBox = await canvas.boundingBox();
		const sourceBox = await source.boundingBox();
		expect(sourceBox && stageBox && sourceBox.x).toBeGreaterThan(
			(stageBox?.x ?? 0) + (stageBox?.width ?? 0) - 1
		);
		await hero.screenshot({ path: journeys.info().outputPath('landscape-code-desktop.png') });
		await inspectorTab.click();
		await expect(source).toHaveCount(0);
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1.5'
		);
		const reset = hero.getByRole('button', { name: 'Reset to preset' });
		await expect(reset).toBeVisible();
		await expect(hero.getByText('Modified by inspector')).toHaveCount(0);
		await codeTab.click();
		await source.getByRole('button', { name: 'Inputs', exact: true }).click();
		await expect(content).toContainText('default: 1.5');
		const editedBuilds = Number(await canvas.getAttribute('data-stage-drawable-builds'));
		await content.fill(
			original.replace(
				'...valleyParams,',
				'...valleyParams,\n\trunoff: { ...valleyParams.runoff, default: 1.3 },'
			)
		);
		await inspectorTab.click();
		await expect(source).toHaveCount(0);
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1.3'
		);
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-drawable-builds')))
			.toBeGreaterThan(editedBuilds);
		expect(demoWorkers()).toHaveLength(3);
		await codeTab.click();
		await source.getByRole('button', { name: 'Inputs', exact: true }).click();
		await expect(content).toContainText('default: 1.3');
		await content.fill('export default (');
		await expect(source.getByLabel('Code diagnostics')).toBeVisible();
		expect(demoWorkers()).toHaveLength(4);
		await content.fill(original.replace('const { seed', 'while (true) {}\n\tconst { seed'));
		await expect(source.getByLabel('Code diagnostics')).toHaveText('Preset execution timed out.');
		await expect.poll(demoWorkers).toHaveLength(6);
		await inspectorTab.click();
		await expect(reset).toBeVisible();
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1.3'
		);
		await reset.focus();
		await expect(reset).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(preset).toBeFocused();
		await expect(preset).toHaveCSS('outline-style', 'solid');
		await expect(preset).toBeInViewport({ ratio: 1 });
		expect(await preset.evaluate((trigger) => trigger.matches(':focus-visible'))).toBe(true);
		await expect(reset).toHaveCount(0);
		await expect.poll(demoWorkers).toHaveLength(7);
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1'
		);
		await codeTab.click();
		await source.getByRole('button', { name: 'Visualization', exact: true }).click();
		await expect(content).toContainText('const valley = catchment.create(runoff);');
		await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
		await inspectorTab.click();
		await expect(source).toHaveCount(0);
	}
);

journeys('opens the landscape side-lake deep link in Plan', async ({ page }) => {
	await open(page, '/landscape?seed=42&relief=1&view=plan');
	await expectLandscapeFrame(page);
	const canvas = (await readyStages(page, 1)).first();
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
	await page.screenshot({ path: journeys.info().outputPath('city-fullscreen-scrolled-390.png') });
});

// City tabs and focus must change the displayed subject. This catches dead controls
// and stale renders in the page wiring. Module tests cover the focus policy. No hooks are added.
journeys('switches city steps and focuses on parcels', async ({ page }) => {
	await open(page, '/city');
	const canvas = (await readyStages(page, 1)).first();
	for (const [step, label] of [
		['Plan', 'City plan showing pedestrian lanes, bridges and holdings'],
		['Districts', 'Stepped district heights above the city plan'],
		['Buildings', 'Occupied buildings on the city height profile'],
		['Lattice', 'Continuous carrier lattice under the stepped district envelope']
	] as const) {
		const option = page
			.getByRole('radiogroup', { name: 'City steps' })
			.getByRole('radio', { name: step, exact: true });
		await renderedChange(canvas, () => option.click());
		await expect(option).toBeChecked();
		await expect(canvas).toHaveAccessibleName(label);
	}
	await renderedChange(canvas, () => choose(page, 'Focus', 'Parcels'));
	await expect(canvas).toHaveAccessibleName(
		'City plan showing pedestrian lanes, bridges and holdings'
	);
});

journeys('edits the executable City presets and restores the shipped source', async ({ page }) => {
	const workers: string[] = [];
	page.on('worker', (worker) => workers.push(worker.url()));
	await open(page, '/city?preset=plan');
	const canvas = (await readyStages(page, 1)).first();
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const stage = hero.locator('.demo-stage');
	const steps = hero.getByRole('radiogroup', { name: 'City steps' });
	const code = hero.getByRole('button', { name: 'Code', exact: true });
	await code.click();
	const source = hero.getByRole('region', { name: 'Preset source' });
	const editor = source.locator('.cm-content');
	for (const [label, projection] of [
		['Plan', 'projectCityStudy'],
		['Buildings', 'readCityStock'],
		['Lattice', 'projectCityLattice'],
		['Districts', 'projectCityDistricts']
	]) {
		await steps.getByRole('radio', { name: label, exact: true }).click();
		await expect(editor).toContainText(projection);
		if (label === 'Buildings') {
			await expect(canvas).toHaveAccessibleName('Occupied buildings on the city height profile');
			await expect(stage).toHaveAttribute('aria-busy', 'true');
		}
		await expect(stage).toHaveAttribute('aria-busy', 'false');
	}
	expect(workers.filter((url) => url.includes('demo.worker'))).toHaveLength(1);
	const shipped = await readFile(
		new URL('../../src/routes/city/presets/2-districts.ts', import.meta.url),
		'utf8'
	);
	await renderedChange(canvas, () =>
		editor.fill(
			shipped.replace('storeys: fields.storeys,', 'storeys: { ...fields.storeys, default: 42 },')
		)
	);
	await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
	await expect(hero.getByRole('slider', { name: 'Peak storeys' })).toHaveAttribute(
		'aria-valuenow',
		'42'
	);
	await hero.screenshot({ path: journeys.info().outputPath('city-code-desktop.png') });
	await hero.getByRole('button', { name: 'Reset to preset' }).click();
	await source.getByRole('button', { name: 'Inputs', exact: true }).click();
	await expect(editor).toContainText('storeys: fields.storeys');
	await expect(stage).toHaveAttribute('aria-busy', 'false');
	await expect(hero.getByRole('slider', { name: 'Peak storeys' })).toHaveAttribute(
		'aria-valuenow',
		'120'
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await hero.screenshot({ path: journeys.info().outputPath('city-code-mobile.png') });
	await steps.getByRole('radio', { name: 'Buildings', exact: true }).click();
	await expect(stage).toHaveAttribute('aria-busy', 'false');
	const stock = await readFile(
		new URL('../../src/routes/city/presets/3-buildings.ts', import.meta.url),
		'utf8'
	);
	await editor.fill(
		stock.replace('Occupied buildings on the city', 'Connected buildings on the city')
	);
	await expect(canvas).toHaveAccessibleName('Connected buildings on the city height profile');
	await expect(stage).toHaveAttribute('aria-busy', 'false');
	await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
});

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(
		`keeps the city hero and fullscreen sidebar usable at ${viewport.width}px`,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			await page.emulateMedia({ colorScheme: viewport.width === 390 ? 'dark' : 'light' });
			await open(page, '/city?seed=42&step=01');
			const canvas = (await readyStages(page, 1)).first();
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
			const overflow = () => page.evaluate(() => document.documentElement.scrollWidth);

			const sidebar = hero.getByRole('complementary');
			await expect(sidebar).toHaveCount(1);
			for (const control of [steps, focus, view, enter]) await expect(control).toBeVisible();
			await expect(canvas).toBeInViewport({ ratio: 1 });
			await expect(enter).toBeInViewport({ ratio: 1 });
			await expect(hero.locator('.stage-view button')).toHaveCount(0);
			await expectNoMeasurements(hero);
			expect(await overflow()).toBe(viewport.width);
			await hero.screenshot({ path: journeys.info().outputPath(`city-${viewport.width}.png`) });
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
			expect(await overflow()).toBe(viewport.width);

			await view.getByRole('radio', { name: 'Plan' }).click();
			await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
			await renderedChange(canvas, () => canvas.press('ArrowRight'));
			await enter.focus();
			const pannedFrame = await canvas.screenshot();
			const original = await canvas.elementHandle();
			const builds = await canvas.getAttribute('data-stage-drawable-builds');
			const frames = async () => Number(await canvas.getAttribute('data-stage-frames'));
			async function expectSameStage(previousFrame: number) {
				await expect.poll(frames).toBeGreaterThan(previousFrame);
				await expect(page.locator(heroCanvas)).toHaveCount(1);
				expect(
					await original.evaluate(
						(element) => element === document.querySelector('.chapter-hero canvas')
					)
				).toBe(true);
				await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
				await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
			}

			const fullscreen = page.locator('.demo-shell:fullscreen');
			let before = await frames();
			await enter.click();
			await expect(fullscreen.locator('canvas')).toHaveCount(1);
			// Headless Chromium initially enters fullscreen at its virtual display size.
			await page.setViewportSize(viewport);
			await expect
				.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight })))
				.toEqual(viewport);
			await expectSameStage(before);
			const canvasBox = await canvas.boundingBox();
			const sidebarBox = await sidebar.boundingBox();
			if (!canvasBox || !sidebarBox)
				throw new Error('Expected fullscreen canvas and sidebar boxes');
			const phone = viewport.width <= 720;
			expect(sidebarBox.x).toBeGreaterThan(canvasBox.x);
			expect(sidebarBox.x + sidebarBox.width).toBeLessThan(canvasBox.x + canvasBox.width);
			if (phone) {
				// The sheet docks under the view, which keeps the full width above it.
				expect(canvasBox.y).toBe(0);
				expect(canvasBox.width).toBe(viewport.width);
				expect(sidebarBox.y).toBeGreaterThanOrEqual(canvasBox.y + canvasBox.height - 1);
				expect(sidebarBox.y + sidebarBox.height).toBeLessThan(viewport.height);
			} else {
				expect(sidebarBox.y).toBeGreaterThan(canvasBox.y);
				expect(sidebarBox.y + sidebarBox.height).toBeLessThan(canvasBox.y + canvasBox.height);
			}
			await expect(sidebar).toHaveCSS('backdrop-filter', /^blur/);
			await fullscreen.screenshot({
				path: journeys.info().outputPath(`city-fullscreen-${viewport.width}.png`)
			});
			await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
			const shownFrame = await frames();
			const hide = sidebar.getByRole('button', { name: 'Hide controls' });
			await hide.click();
			await expect(focus).toBeHidden();
			if (phone) {
				// Without the sheet the view takes the whole screen.
				await expect.poll(async () => (await canvas.boundingBox())?.height).toBe(viewport.height);
				await expect(sidebar.getByRole('button', { name: 'Show controls' })).toBeInViewport({
					ratio: 1
				});
				await page.screenshot({
					path: journeys.info().outputPath(`city-fullscreen-hidden-${viewport.width}.png`)
				});
			}
			await sidebar.getByRole('button', { name: 'Show controls' }).click();
			await expect(focus).toBeVisible();
			// A floating sidebar leaves the stage untouched; a docked sheet resizes it.
			if (!phone) expect(await frames()).toBe(shownFrame);

			await choose(page, 'Focus', 'Parcels');
			await choose(page, 'Focus', 'All');
			before = await frames();
			await exit.click();
			await expect(enter).toBeFocused();
			await expect(fullscreen).toHaveCount(0);
			await expectSameStage(before);
			await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
			expect((await canvas.screenshot()).equals(pannedFrame)).toBe(true);
		}
	);
}

// Readouts must follow the pointer, while drawable builds wait for a commit.
// Taper must render during the gesture and reuse existing geometry.
// The visible value sits in the slider's label row beside its name.
function readout(slider: Locator) {
	return slider.locator(
		'xpath=ancestor::div[contains(@class, "control-slider-field")][1]//*[contains(@class, "control-slider-value")]'
	);
}

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(`reads city storeys and lattice at ${viewport.width}px`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await open(page, '/city');
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
		const steps = hero.getByRole('radiogroup', { name: 'City steps' });
		const peak = hero.getByRole('slider', { name: 'Peak storeys' });
		await expect(peak).toHaveAttribute('aria-valuenow', '120');
		await expect(hero.getByRole('slider', { name: 'Parcel limit' })).toHaveAttribute(
			'aria-valuenow',
			'24'
		);
		await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
		await hero.screenshot({ path: journeys.info().outputPath(`buildings-${viewport.width}.png`) });
		await renderedChange(canvas, () => steps.getByRole('radio', { name: 'Lattice' }).click());
		await hero.screenshot({ path: journeys.info().outputPath(`lattice-${viewport.width}.png`) });
		await renderedChange(canvas, () => choose(page, 'Focus', 'Height'));
		await expect(page.getByRole('figure', { name: 'Column height in storeys' })).toBeVisible();
		await renderedChange(canvas, () => peak.press('Home'));
		await expect(peak).toHaveAttribute('aria-valuenow', '1');

		await page.emulateMedia({ colorScheme: 'dark' });
		await open(page, '/city');
		await readyStages(page, 1);
		await expect(() => expectStageIdle(page, canvas)).toPass({ timeout: 15_000 });
		await hero.screenshot({
			path: journeys.info().outputPath(`buildings-dark-${viewport.width}.png`)
		});
		await renderedChange(canvas, () => steps.getByRole('radio', { name: 'Lattice' }).click());
		await hero.screenshot({
			path: journeys.info().outputPath(`lattice-dark-${viewport.width}.png`)
		});
	});
}

journeys('switches City to Plan during the Buildings detail pass', async ({ page }) => {
	const workers: string[] = [];
	page.on('worker', (worker) => workers.push(worker.url()));
	await open(page, '/city?preset=buildings');
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const stage = hero.locator('.demo-stage');
	const canvas = stage.locator('canvas');
	await expect(canvas).toHaveAccessibleName('Occupied buildings on the city height profile');
	await expect(stage).toHaveAttribute('aria-busy', 'true');
	const mounted = await canvas.elementHandle();
	await hero
		.getByRole('radiogroup', { name: 'City steps' })
		.getByRole('radio', { name: 'Plan', exact: true })
		.click();
	await expect(canvas).toHaveAccessibleName(
		'City plan showing pedestrian lanes, bridges and holdings'
	);
	await expect(stage).toHaveAttribute('aria-busy', 'false');
	await readyStages(page, 1);
	expect(await mounted.evaluate((element) => element.isConnected)).toBe(true);
	expect(workers.filter((url) => url.includes('demo.worker'))).toHaveLength(1);
});

journeys('sends City taper changes to an edited preset', async ({ page }) => {
	await open(page, '/city?preset=districts');
	const canvas = (await readyStages(page, 1)).first();
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const taper = hero.getByRole('slider', { name: 'Taper', exact: true });
	await taper.press('Home');
	await hero.getByRole('button', { name: 'Code', exact: true }).click();
	const source = hero.getByRole('region', { name: 'Preset source' });
	const shipped = await readFile(
		new URL('../../src/routes/city/presets/2-districts.ts', import.meta.url),
		'utf8'
	);
	await source
		.locator('.cm-content')
		.fill(
			shipped.replace(
				'projectCityStudy(study, stage, {',
				'projectCityStudy(study, { ...stage, label: String(input.taper) }, {'
			)
		);
	await expect(canvas).toHaveAccessibleName('-1');
	await taper.press('End');
	await expect(canvas).toHaveAccessibleName('1');
	await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
});

journeys('commits city geometry sliders and previews taper live', async ({ page }) => {
	await open(page, '/city?step=04&seed=42&parcels=12&storeys=21&complexity=0&taper=-1');
	const canvas = (await readyStages(page, 1)).first();
	const paint = () => page.screenshot();
	const stageCount = async (name: 'builds' | 'drawable-builds' | 'frames') =>
		Number(await canvas.getAttribute(`data-stage-${name}`));
	const inputs = [
		{ label: 'Parcel limit', values: ['16', '20', '24'] },
		{ label: 'Peak storeys', values: ['35', '75', '120'] },
		{ label: 'Complexity', values: ['0.17', '0.33', '0.5'] },
		{ label: 'Taper', values: ['-0.75', '-0.25', '0'] }
	];
	for (const { label, values } of inputs) {
		const slider = page.getByRole('slider', { name: label, exact: true });
		await slider.scrollIntoViewIfNeeded();
		await paint();
		const initialBatches = await stageCount('builds');
		const initialBuilds = await stageCount('drawable-builds');
		const track = await slider.locator('..').boundingBox();
		const thumb = await slider.boundingBox();
		if (!track || !thumb) throw new Error(`Cannot locate the ${label} slider`);
		const min = Number(await slider.getAttribute('aria-valuemin'));
		const max = Number(await slider.getAttribute('aria-valuemax'));
		const y = thumb.y + thumb.height / 2;
		await page.mouse.move(thumb.x + thumb.width / 2, y);
		await page.mouse.down();
		for (const value of values) {
			const frames = await stageCount('frames');
			const fraction = (Number(value) - min) / (max - min);
			await page.mouse.move(track.x + track.width * fraction, y);
			await expect(readout(slider)).toHaveText(value);
			if (label === 'Taper') {
				await expect.poll(() => stageCount('frames')).toBeGreaterThan(frames);
			}
			await paint();
			expect(await stageCount('builds'), `${label} build batches while dragging`).toBe(
				initialBatches
			);
			expect(await stageCount('drawable-builds'), `${label} while dragging`).toBe(initialBuilds);
		}
		await page.mouse.up();
		if (label !== 'Taper') {
			await expect.poll(() => stageCount('builds')).toBe(initialBatches + 1);
			expect(await stageCount('drawable-builds')).toBeGreaterThan(initialBuilds);
		}
		await paint();
		expect(await stageCount('builds'), `${label} cumulative stage builds for one gesture`).toBe(
			label === 'Taper' ? initialBatches : initialBatches + 1
		);
		if (label === 'Taper') {
			expect(await stageCount('drawable-builds'), 'Taper must reuse existing drawables').toBe(
				initialBuilds
			);
		}
	}

	const size = page.getByRole('slider', { name: 'Parcel limit', exact: true });
	const builds = await stageCount('drawable-builds');
	await size.press('ArrowRight');
	await expect(readout(size)).toHaveText('25');
	await expect.poll(() => stageCount('drawable-builds')).toBeGreaterThan(builds);

	const citySummary = async () => {
		const scene = {
			subject: await canvas.getAttribute('aria-label'),
			view: await canvas.getAttribute('data-stage-view'),
			drawables: await canvas.getAttribute('data-stage-drawables')
		};
		const focus = page.getByRole('combobox', { name: 'Focus', exact: true });
		await focus.click();
		await expect(page.getByRole('option', { name: 'Parcels', exact: true })).toBeVisible();
		const choices = await page.getByRole('option').allTextContents();
		await page.keyboard.press('Escape');
		return { scene, choices, active: await focus.innerText() };
	};
	const committed = await citySummary();
	await open(page, '/city?step=04&seed=42&parcels=25&storeys=120&complexity=0.5&taper=0');
	await readyStages(page, 1);
	expect(await citySummary()).toEqual(committed);
	for (const { label, values } of inputs.slice(1)) {
		await expect(readout(page.getByRole('slider', { name: label, exact: true }))).toHaveText(
			values[values.length - 1]
		);
	}
	await expect(readout(size)).toHaveText('25');

	await page.getByRole('link', { name: 'City', exact: true }).click();
	await expect(page).toHaveURL(/\/city$/);
	for (const [label, value] of [
		['Parcel limit', '24'],
		['Peak storeys', '120'],
		['Complexity', '0.35']
	]) {
		await expect(readout(page.getByRole('slider', { name: label, exact: true }))).toHaveText(value);
	}
});

journeys('changes the /surfaces plate level and transparency on one stage', async ({ page }) => {
	await open(page, '/surfaces');
	const canvas = (await readyStages(page, 1)).first();
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Material specimens' });
	const transparency = hero.getByRole('switch', { name: 'Transparency' });
	const builds = () => canvas.getAttribute('data-stage-drawable-builds');
	await expectNoMeasurements(hero);
	await renderedChange(canvas, () => choose(page, 'Walls', 'Stripe laminate'));
	const module = hero.getByRole('slider', { name: /Pattern scale/ });
	await module.press('ArrowRight');
	await expect(module).toHaveAttribute('aria-valuenow', '1.25');
	await renderedChange(canvas, () => choose(page, 'Specimen', 'Plates'));
	await expect(page).toHaveURL(/\?specimen=board$/);
	await expect(module).toHaveAttribute('aria-valuenow', '1.25');
	await expect(canvas).toHaveAttribute('aria-label', /^Sample plates:/);
	await expect(hero.getByRole('combobox', { name: 'Walls' })).toHaveCount(0);
	await renderedChange(canvas, () => choose(page, 'Level', 'Plain'));

	const beforeDisplay = await builds();
	for (const display of ['transparency', 'normal']) {
		await transparency.click();
		await expect(canvas).toHaveAttribute('data-stage-display', display);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', beforeDisplay ?? '');
	}
	await renderedChange(canvas, () => choose(page, 'Specimen', 'Body'));
	await expect(canvas).toHaveAttribute('aria-label', /^Stripe laminate library model/);
	await expect(hero.getByRole('combobox', { name: 'Level' })).toHaveText('Plain');
	await expectNoMeasurements(hero);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
});

journeys('hydrates /surfaces capture URLs for both specimens', async ({ page }) => {
	await open(page, '/surfaces?specimen=board&show=stripe&level=mid');
	let canvas = (await readyStages(page, 1)).first();
	await expect(canvas).toHaveAttribute('aria-label', 'Sample plates: Stripe laminate');
	await expect(page.getByRole('combobox', { name: 'Level' })).toHaveText('Mid');
	await expect(page.getByRole('combobox', { name: 'Walls' })).toHaveCount(0);

	await open(page, '/surfaces?specimen=body&body=stripe');
	canvas = (await readyStages(page, 1)).first();
	await expect(canvas).toHaveAttribute('aria-label', /^Stripe laminate library model/);
	await expect(page.getByRole('combobox', { name: 'Walls' })).toHaveText('Stripe laminate');

	const capture =
		'/surfaces?show=stripe&levels=near,pencil&display=transparency&module=1.5&seed=42&body=cork&zoom=1.2&bodyZoom=0.8';
	await open(page, capture);
	canvas = (await readyStages(page, 1)).first();
	await expect(canvas).toHaveAttribute(
		'aria-label',
		'Sample plates: Stripe laminate (Near), Stripe laminate (Pencil)'
	);
	await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
	await expect(page.getByRole('slider', { name: /Pattern scale/ })).toHaveAttribute(
		'aria-valuenow',
		'1.5'
	);
	await expect(page.getByRole('slider', { name: 'Seed' })).toHaveAttribute('aria-valuenow', '42');
	await choose(page, 'Specimen', 'Body');
	await expect(canvas).toHaveAttribute('aria-label', /^Cork library model/);
	const search = new URL(page.url()).searchParams;
	search.delete('specimen');
	expect(search.toString()).toBe(new URL(capture, page.url()).searchParams.toString());

	await choose(page, 'Specimen', 'Plates');
	const comparison = page.getByRole('switch', { name: 'Compare levels' });
	await expect(comparison).toBeChecked();
	await choose(page, 'Level', 'Far');
	await expect(comparison).not.toBeChecked();
	await expect(canvas).toHaveAttribute('aria-label', 'Sample plates: Stripe laminate');
});

for (const [width, colorScheme] of [
	[1440, 'light'],
	[390, 'dark']
] as const) {
	journeys(`keeps the /surfaces shell usable at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme });
		await open(page, '/surfaces');
		const canvas = (await readyStages(page, 1)).first();
		await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
		const hero = page.getByRole('region', { name: 'Material specimens' });
		const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
		await expect(enter).toBeInViewport();
		await hero.screenshot({ path: journeys.info().outputPath('surfaces.png') });
		await enter.click();
		const fullscreen = page.locator('.demo-shell:fullscreen');
		await expect(fullscreen.locator('canvas')).toHaveCount(1);
		await choose(page, 'Specimen', 'Plates');
		await expect(hero.getByRole('combobox', { name: 'Walls' })).toHaveCount(0);
		await choose(page, 'Specimen', 'Body');
		await choose(page, 'Walls', 'Perforated sheet');
		await page.keyboard.press('Escape');
		await expect(fullscreen).toHaveCount(0);
		await expect(enter).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	});
}

for (const [route, preset, filename, edit] of [
	['surfaces', 'Stripe laminate', '3-stripes', "default: 'cork'"],
	['architecture', 'Setback', '2-setback', "default: 'baseline'"]
] as const) {
	journeys(`edits the /${route} preset in the shared code panel`, async ({ page }) => {
		await open(page, `/${route}`);
		const canvas = (await readyStages(page, 1)).first();
		const shell = page.locator('.demo-shell');
		await expect(shell.locator('.cm-editor')).toHaveCount(0);
		await choose(page, 'Preset', preset);
		await expectNoMeasurements(shell);
		await renderedChange(canvas, () => shell.getByRole('radio', { name: 'Plan' }).click());
		// Side-wall cladding edits need an oblique view to show in the rendered pixels.
		if (route === 'surfaces')
			await renderedChange(canvas, () => shell.getByRole('radio', { name: 'Iso' }).click());
		await shell.getByRole('button', { name: 'Code', exact: true }).click();
		const editor = shell.locator('.cm-content');
		await shell.getByRole('button', { name: 'Visualization', exact: true }).click();
		await expect(editor).toContainText('function draw');
		const original = await readFile(
			new URL(`../../src/routes/${route}/presets/${filename}.ts`, import.meta.url),
			'utf8'
		);
		const revised = original.replace(
			route === 'surfaces' ? "default: 'stripe'" : "default: 'setback'",
			edit
		);
		expect(revised).not.toBe(original);
		await renderedChange(canvas, () => editor.fill(revised));
		await expect(shell.getByLabel('Code diagnostics')).toHaveCount(0);
		await shell.getByRole('button', { name: 'Inputs', exact: true }).click();
		await expect(editor).toContainText(edit);
		await shell.screenshot({ path: journeys.info().outputPath(`${route}-code.png`) });
		await shell.getByRole('button', { name: 'Code', exact: true }).click();
		await renderedChange(canvas, () =>
			shell.getByRole('button', { name: 'Reset to preset' }).click()
		);
		await expect(shell.getByRole('combobox', { name: 'Preset' })).toBeFocused();
		await expect(shell.locator('canvas')).toHaveCount(1);
	});
}

journeys('keeps the Court house preset when opening /architecture?sheet=town', async ({ page }) => {
	await open(page, '/architecture?sheet=town');
	await readyStages(page, 1);
	const shell = page.locator('.demo-shell');
	await expect(shell.getByRole('combobox', { name: 'Show' })).toHaveText('Town');
	await shell.getByRole('button', { name: 'Reset to preset' }).click();
	await expect(shell.getByRole('combobox', { name: 'Show' })).toContainText('One house');
});

journeys('uses the accordion drawing specimen and restores preset focus', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await open(page, '/interface');
	const sidebar = page.getByRole('complementary', { name: 'Drawing controls' });
	const preset = sidebar.getByRole('combobox', { name: 'Preset' });
	const width = sidebar.getByRole('slider', { name: 'Block width (m)' });
	await expect(width).toHaveAttribute('aria-valuenow', '12');
	await width.press('ArrowRight');
	await expect(width).toHaveAttribute('aria-valuenow', '13');
	await sidebar.getByRole('button', { name: 'Reset to preset' }).press('Enter');
	await expect(preset).toBeFocused();
	await expect(preset).toHaveCSS('outline-style', 'solid');
	await expect(preset).toBeInViewport({ ratio: 1 });
	await expect(width).toHaveAttribute('aria-valuenow', '12');
	await sidebar.getByRole('button', { name: 'Drawing', exact: true }).click();
	await sidebar.getByRole('button', { name: 'New drawing' }).click();
	await expect(sidebar.getByText('Drawing 2 · Grid on')).toBeVisible();
	await expectNoMeasurements(page.getByRole('region', { name: 'Inspector', exact: true }));
	await sidebar.screenshot({ path: journeys.info().outputPath('inspector-specimen-390.png') });
});

// The material experiment must repaint the cut-out from a preset, from a surface clicked in the
// view and from the sidebar, and isolate one element. This catches a lost pick ray, stale
// drawables and a broken mode switch that the module tests cannot see. No hooks are added.
for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(
		`picks and repaints surfaces of the blocks cut-out at ${viewport.width}px`,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			await open(page, '/blocks');
			const canvas = (await readyStages(page, 1)).first();
			const shot = (name: string) =>
				canvas.screenshot({
					...unobstructedCanvas,
					path: journeys.info().outputPath(`blocks-${name}-${viewport.width}.png`)
				});
			await canvas.scrollIntoViewIfNeeded();
			await shot('district');
			await renderedChange(canvas, () => choose(page, 'Preset', 'Workshop'));
			const box = await canvas.boundingBox();
			if (!box) throw new Error('Missing canvas box');
			await renderedChange(canvas, () =>
				page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
			);
			const status = page.getByRole('status').filter({ hasText: /^Picked / });
			await expect(status).toHaveText(/^Picked \w[\w ]* on \w+\.$/);
			const surface = page.getByRole('combobox', { name: 'Surface', exact: true });
			const picked = (await status.innerText()).match(/^Picked (.+) on /)?.[1];
			await expect(surface).toHaveText(picked ?? '');
			await renderedChange(canvas, () => choose(page, 'Material', 'Perforated sheet'));
			await expect(page.getByRole('combobox', { name: 'Preset', exact: true })).toHaveText(
				'Custom'
			);
			await shot('picked');
			await renderedChange(canvas, () =>
				page.getByRole('radio', { name: 'Single view', exact: true }).click()
			);
			await shot('single');
			const other = picked === 'Roof' ? 'Plinth' : 'Roof';
			await renderedChange(canvas, () => choose(page, 'Surface', other));
			await renderedChange(canvas, () =>
				page.getByRole('radio', { name: 'City cut-out', exact: true }).click()
			);
		}
	);
}

// The browser's save must carry the same revisions as the Bun default-town contract.
journeys('saves the default town with engine-portable revisions', async ({ page }) => {
	await open(page, '/sandbox');
	await readyStages(page, 1);
	const saved = await saveSandbox(page, 'sandbox.json');
	expect(JSON.parse(await readFile(saved, 'utf8')).world).toMatchObject({
		terrainRevision: '["valley",4,1201,{"sinuosity":1.15,"relief":0,"runoff":1}]',
		// 07d7b48e removes crossings whose decks cannot be certified against the terrain.
		topologyRevision: 'baa92bce668dc708',
		registryRevision: 'city-assets/4'
	});
});

journeys(
	'pans with the sandbox Paint tool active and keeps R for Reseed (#168)',
	async ({ page }) => {
		await open(page, '/sandbox');
		const canvas = (await readyStages(page, 1)).first();
		await expect(canvas).toHaveAttribute('data-stage-drawables', /^[1-9]/);
		const stage = page.locator('[data-sandbox-placements]');
		await expect(page.getByRole('radio', { name: 'Paint', exact: true })).toBeChecked();
		await expect(stage).toHaveAttribute('data-sandbox-placements', '0');
		const initial = await cameraState(canvas);
		await mouseDrag(page, canvas, 'right');
		await expect.poll(async () => (await cameraState(canvas)).center).not.toBe(initial.center);
		const panned = await cameraState(canvas);
		expect(panned.direction).toBe(initial.direction);
		expect(panned.width).toBe(initial.width);
		await expect(stage).toHaveAttribute('data-sandbox-placements', '0');
		await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
		await expect(canvas).toBeFocused();
		await page.keyboard.press('r');
		await expect(page.getByRole('radio', { name: 'Reseed', exact: true })).toBeChecked();
		expect(await cameraState(canvas)).toEqual(panned);
		await page.getByRole('button', { name: 'Reset view' }).click();
		await expect.poll(() => cameraState(canvas)).toEqual(initial);
		await page
			.getByRole('region', { name: 'Editable town' })
			.screenshot({ path: journeys.info().outputPath('sandbox-desktop.png') });
	}
);

journeys('loads a sandbox/3 save through the mobile fullscreen sidebar', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await open(page, '/sandbox');
	const canvas = (await readyStages(page, 1)).first();
	const hero = page.getByRole('region', { name: 'Editable town' });
	const sidebar = hero.getByRole('complementary', { name: 'Editable town controls' });
	const stage = page.locator('[data-sandbox-placements]');
	await expect(hero.locator('.stage-view button')).toHaveCount(0);
	await expectNoMeasurements(hero);

	const enter = sidebar.getByRole('button', { name: 'Enter fullscreen' });
	await enter.click();
	await expect(page.locator('.demo-shell:fullscreen')).toHaveCount(1);
	await expect(sidebar).toHaveCSS('backdrop-filter', /^blur/);
	const chooser = page.waitForEvent('filechooser');
	await sidebar.getByRole('button', { name: 'Load' }).click();
	await (
		await chooser
	).setFiles({
		name: 'sandbox-3.json',
		mimeType: 'application/json',
		buffer: await readFile(
			new URL('../../src/lib/world/sandbox-world/sandbox-3.fixture.json', import.meta.url)
		)
	});
	await expect(stage).toHaveAttribute('data-sandbox-placements', '2');
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	await sidebar.getByRole('button', { name: 'Redo', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', '1');
	await sidebar.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', '2');
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');

	await sidebar.getByRole('button', { name: 'Hide controls' }).click();
	await expect(sidebar.getByRole('button', { name: 'Load' })).toBeHidden();
	await sidebar.getByRole('button', { name: 'Show controls' }).click();
	await hero.screenshot({ path: journeys.info().outputPath('sandbox-fullscreen-390.png') });
	await sidebar.getByRole('button', { name: 'Exit fullscreen' }).click();
	await expect(enter).toBeFocused();
	await expect(canvas).toHaveAttribute('data-stage-ready', 'true');
	const saved = JSON.parse(
		await readFile(await saveSandbox(page, 'sandbox-upgraded.json'), 'utf8')
	);
	expect(saved).toMatchObject({ format: 'sandbox/4', position: 2 });
	expect(saved.strokes).toHaveLength(3);
});

// Painting and erasing change the document, and history and file actions preserve its contents.
// This catches broken pointer handling, queue drains and file wiring beyond model tests.
// Inputs are real mouse strokes and a browser download. No app hooks are added.
journeys('paints, erases, uses history and reloads the saved sandbox', async ({ page }) => {
	await open(page, '/sandbox');
	const canvas = (await readyStages(page, 1)).first();
	const stage = page.locator('[data-sandbox-placements]');
	const placements = async () => Number(await stage.getAttribute('data-sandbox-placements'));
	const erase = page.getByRole('radio', { name: 'Erase', exact: true });
	const plan = page.getByRole('radio', { name: 'Plan', exact: true });
	await expect(stage).toHaveAttribute('data-sandbox-placements', '0');
	await plan.click();
	await expect(plan).toBeChecked();

	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	await canvas.scrollIntoViewIfNeeded();
	const box = await canvas.boundingBox();
	if (!box) throw new Error('The sandbox canvas has no bounds');
	const stroke = async (row = 0.52) => {
		const y = box.y + box.height * row;
		await page.mouse.move(box.x + box.width * 0.35, y);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.65, y, { steps: 16 });
		await page.mouse.up();
	};
	const beforePaint = await canvas.screenshot();
	await stroke();
	await expect.poll(placements).toBeGreaterThan(0);
	await expect(page.getByRole('status')).toContainText(/\b[1-9]\d* houses? placed\b/);
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	// Park the pointer off the canvas so the hover contour clears before comparing drawn houses.
	await page.mouse.move(0, 0);
	await expect.poll(async () => (await canvas.screenshot()).equals(beforePaint)).toBe(false);
	const painted = await placements();

	await erase.click();
	await stroke();
	await expect.poll(placements).toBeLessThan(painted);
	await expect(page.getByRole('status')).toContainText(/\b[1-9]\d* houses? erased\b/);
	const erased = await placements();
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', String(painted));
	await page.getByRole('button', { name: 'Redo', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', String(erased));

	// Save the restored, nonempty document even when the erase stroke crossed all painted parcels.
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', String(painted));
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');

	await page.getByRole('radio', { name: 'Paint', exact: true }).click();
	const grove = page.getByRole('radio', { name: 'Grove', exact: true });
	await grove.click();
	await expect(grove).toBeChecked();
	for (const row of [0.59, 0.45, 0.66]) {
		await stroke(row);
		if ((await placements()) > painted) break;
	}
	await expect.poll(placements).toBeGreaterThan(painted);
	await expect(page.getByRole('status')).toContainText(/\b[1-9]\d* groves? placed\b/);
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	const mixed = await placements();
	const saved = await saveSandbox(page, 'sandbox.json');

	await page.getByRole('button', { name: 'Clear', exact: true }).click();
	await expect(stage).toHaveAttribute('data-sandbox-placements', '0');
	const chooserEvent = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Load', exact: true }).click();
	await (await chooserEvent).setFiles(saved);
	await expect(stage).toHaveAttribute('data-sandbox-placements', String(mixed));
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	const resaved = await saveSandbox(page, 'sandbox-restored.json');
	// The public format stores an edit log and its position. Equality preserves the
	// placement addresses, assets, parameters and seeds, including the redo history.
	const original = JSON.parse(await readFile(saved, 'utf8'));
	const saveText = JSON.stringify(original.strokes);
	expect(saveText).toContain('house/court-neutral');
	expect(saveText).toContain('park/grove');
	expect(JSON.parse(await readFile(resaved, 'utf8'))).toEqual(original);
});

journeys(
	'previews sandbox storey drags and Plan levels without editing the town',
	async ({ page }) => {
		await open(page, '/sandbox');
		const canvas = (await readyStages(page, 1)).first();
		const stage = page.locator('[data-sandbox-placements]');
		const status = page.getByRole('status');
		await canvas.scrollIntoViewIfNeeded();
		const box = await canvas.boundingBox();
		if (!box) throw new Error('The sandbox canvas has no bounds');

		// Paint existing stock first so both preview modes run over a populated town and
		// preserve the complete saved sandbox/3 document verbatim.
		await page.getByRole('radio', { name: 'Plan', exact: true }).click();
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		const paintY = box.y + box.height * 0.52;
		await page.mouse.move(box.x + box.width * 0.35, paintY);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.65, paintY, { steps: 12 });
		await page.mouse.up();
		await expect
			.poll(async () => Number(await stage.getAttribute('data-sandbox-placements')))
			.toBeGreaterThan(0);
		await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
		const beforeFile = await saveSandbox(page, 'sandbox-before-preview.json');
		const beforeDoc = JSON.parse(await readFile(beforeFile, 'utf8'));
		expect(beforeDoc.strokes.length).toBeGreaterThan(0);

		await page.getByRole('radio', { name: 'Iso', exact: true }).click();
		await expect(canvas).toHaveAttribute('data-stage-view', 'iso');
		await page.getByRole('radio', { name: 'Preview storeys', exact: true }).click();
		const baseCount = Number(await canvas.getAttribute('data-stage-drawables'));
		const x = box.x + box.width * 0.46;
		const y = box.y + box.height * 0.52;
		const startDrag = async (steps: number) => {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x, y - box.height * 0.22, { steps });
			await expect(status).toContainText(/Previewing storeys \d+–\d+/);
			await expect(canvas).toHaveAttribute('data-stage-drawables', String(baseCount + 1));
			return status.innerText();
		};
		const fast = await startDrag(1);
		await page.mouse.up();
		await expect(status).toContainText('Drag up or down on a fine cell');
		await expect(canvas).toHaveAttribute('data-stage-drawables', String(baseCount));
		expect(await startDrag(12)).toBe(fast);
		await canvas.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse' });
		await page.mouse.up();
		await expect(status).toContainText('Drag up or down on a fine cell');
		await expect(canvas).toHaveAttribute('data-stage-drawables', String(baseCount));

		await page.getByRole('radio', { name: 'Plan', exact: true }).click();
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await page.mouse.click(box.x + box.width * 0.42, y);
		await expect(status).toContainText('Previewing storey 1');
		await choose(page, 'Storey', '2');
		await expect(status).toContainText('Previewing storey 2');
		await expect(canvas).toHaveAttribute('data-stage-drawables', String(baseCount + 1));
		const afterFile = await saveSandbox(page, 'sandbox-after-preview.json');
		expect(JSON.parse(await readFile(afterFile, 'utf8'))).toEqual(beforeDoc);
		await page.getByRole('radio', { name: 'Iso', exact: true }).click();
		await expect(page.getByRole('combobox', { name: 'Storey', exact: true })).toHaveCount(0);
		await expect(canvas).toHaveAttribute('data-stage-drawables', String(baseCount));
	}
);

// Town review controls must preserve combined URL selections across reloads without rebuilding
// house geometry on focus switches. Catches broken shallow routing or dropped query params.
journeys('preserves town review focus, frame and view across reloads', async ({ page }) => {
	if (process.env.CI === 'true') {
		journeys.setTimeout(120_000);
		page.setDefaultTimeout(townSwiftShaderTimeoutMs);
	}
	await open(page, '/town?focus=plan');
	const canvas = (await readyStages(page, 1)).first();
	await expect(page.getByRole('status')).toHaveCount(0, { timeout: 60_000 });

	const builds = await canvas.getAttribute('data-stage-drawable-builds');
	expect(Number(builds)).toBeGreaterThan(0);

	await choose(page, 'Focus', 'Paths and rail');
	await page
		.getByRole('radiogroup', { name: 'Frame' })
		.getByRole('radio', { name: 'Quarter', exact: true })
		.click();
	await page
		.getByRole('radiogroup', { name: 'View' })
		.getByRole('radio', { name: 'Plan', exact: true })
		.click();

	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
	await expect(page).toHaveURL(/focus=paths/);
	await expect(page).toHaveURL(/frame=quarter/);
	await expect(page).toHaveURL(/view=plan/);
	await page.getByRole('switch', { name: 'Transparency' }).click();
	await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
	await expect(page).toHaveURL(/display=transparency/);

	// Structure is built lazily on first selection and then cached across focus switches.
	const beforeStructure = Number(await canvas.getAttribute('data-stage-frames'));
	await choose(page, 'Focus', 'Structure');
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
		.toBeGreaterThan(beforeStructure);
	const withStructureBuilds = await canvas.getAttribute('data-stage-drawable-builds');
	expect(Number(withStructureBuilds)).toBeGreaterThan(Number(builds));
	await choose(page, 'Focus', 'Paths and rail');
	await expect(canvas).toHaveAttribute('data-stage-drawable-builds', withStructureBuilds ?? '');
	await expect(page).toHaveURL(/focus=paths/);

	await page.reload();
	await expect(page.getByRole('status')).toHaveCount(0, { timeout: 60_000 });
	const reloaded = (await readyStages(page, 1)).first();
	await expect(reloaded).toHaveAttribute('data-stage-view', 'plan');
	await expect(reloaded).toHaveAttribute('data-stage-display', 'transparency');
	await expect(page.getByRole('combobox', { name: 'Focus', exact: true })).toHaveText(
		'Paths and rail'
	);
	await expect(
		page
			.getByRole('radiogroup', { name: 'Frame' })
			.getByRole('radio', { name: 'Quarter', exact: true })
	).toBeChecked();

	// The paths focus keeps navigation checks within SwiftShader's frame budget.
	const hero = page.getByRole('region', { name: 'Whole-town review' });
	await expectCameraReset(hero, reloaded);
	await hero.screenshot({ path: journeys.info().outputPath('town-sidebar.png') });
	const frames = Number(await reloaded.getAttribute('data-stage-frames'));
	await page.setViewportSize({ width: 390, height: 844 });
	await expect
		.poll(async () => Number(await reloaded.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frames);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
	await hero.screenshot({ path: journeys.info().outputPath('town-sidebar-390.png') });
});

journeys(
	'renders the grown /town skyline and ground-access /paths/valley',
	async ({ page }, info) => {
		journeys.setTimeout(120_000);
		page.setDefaultTimeout(townSwiftShaderTimeoutMs);
		await open(page, '/town?extent=city');
		await expect(page.getByRole('radio', { name: 'Grown center' })).toBeChecked();
		await expect(page.locator('canvas[data-stage-ready="true"]')).toBeVisible({
			timeout: townSwiftShaderTimeoutMs
		});
		const town = (await readyStages(page, 1)).first();
		await expect.poll(() => distinctPixels(town), { timeout: townSwiftShaderTimeoutMs }).toBe(true);
		await page
			.getByRole('region', { name: 'Whole-town review' })
			.screenshot({ path: info.outputPath('grown-town.png') });
		await open(page, '/paths/valley?route=on&frame=route');
		const valley = (await readyStages(page, 1)).first();
		await expect(page.getByRole('combobox', { name: 'Walkway level' })).toHaveCount(0);
		const valleyHero = page.getByRole('region', { name: 'Walking network and elevated rail' });
		await expect(valley).toHaveAccessibleName(
			'Highlighted walking route from a parcel portal to a station'
		);
		await expectNoMeasurements(valleyHero);
		await expectCameraReset(valleyHero, valley);
		await expect.poll(() => distinctPixels(valley)).toBe(true);
		await valleyHero.screenshot({ path: info.outputPath('valley-station-route.png') });

		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		await page
			.getByRole('radiogroup', { name: 'View' })
			.getByRole('radio', { name: 'Plan' })
			.click();
		await expect(valley).toHaveAttribute('data-stage-view', 'plan');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await valleyHero.screenshot({ path: info.outputPath('valley-mobile.png') });
	}
);

journeys(
	'keeps structural controls and camera reset in the mobile fullscreen sidebar',
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		await open(page, '/architecture/structure?scene=portal');
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'Structural member study' });
		await expectNoMeasurements(hero);
		await expectCameraReset(hero, canvas);
		const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
		await enter.click();
		await expect(page.locator('.chapter-hero:fullscreen')).toHaveCount(1);
		await choose(page, 'Frame', 'Tied truss');
		await expect(canvas).toHaveAccessibleName(/^Tied truss/);
		await hero.screenshot({ path: journeys.info().outputPath('structure-fullscreen-390.png') });
		await hero.getByRole('button', { name: 'Exit fullscreen' }).click();
		await expect(enter).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
	}
);

// Protects the stage's three.js demand-render and teardown lifecycle on upgrades: a mounted stage
// must render a frame, stay idle without spinning requestAnimationFrame, and release cleanly on unmount.
journeys(
	'renders landscape on demand, stays idle and tears down cleanly after unmount',
	async ({ page }) => {
		await openLandscape(page);
		const canvas = (await readyStages(page, 1)).first();
		const framesAtIdle = Number(await canvas.getAttribute('data-stage-frames'));
		expect(framesAtIdle).toBeGreaterThan(0);

		const idleRafs = await page.evaluate(
			() =>
				new Promise<number>((resolve) => {
					const original = window.requestAnimationFrame.bind(window);
					let scheduled = 0;
					window.requestAnimationFrame = (callback) => {
						scheduled++;
						return original(callback);
					};
					window.setTimeout(() => {
						window.requestAnimationFrame = original;
						resolve(scheduled);
					}, 250);
				})
		);
		expect(idleRafs).toBe(0);
		expect(Number(await canvas.getAttribute('data-stage-frames'))).toBe(framesAtIdle);

		await page.getByRole('link', { name: 'City Design System', exact: true }).click();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.locator('canvas[data-stage-ready]')).toHaveCount(0);
		const postUnmountRafs = await page.evaluate(
			() =>
				new Promise<number>((resolve) => {
					const original = window.requestAnimationFrame.bind(window);
					let scheduled = 0;
					window.requestAnimationFrame = (callback) => {
						scheduled++;
						return original(callback);
					};
					window.setTimeout(() => {
						window.requestAnimationFrame = original;
						resolve(scheduled);
					}, 150);
				})
		);
		expect(postUnmountRafs).toBe(0);
	}
);

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(
			`updates the /paths schematic at ${viewport.width}px in ${colorScheme} mode`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				await page.emulateMedia({ colorScheme });
				await open(page, '/paths/schematic');
				await expect(page.locator('canvas[data-stage-ready="true"]')).toBeVisible({
					timeout: 5_000
				});
				const canvas = (await readyStages(page, 1)).first();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				expect(await distinctPixels(canvas)).toBe(true);
				const hero = page.getByRole('region', { name: 'Walking network schematic' });
				const sidebar = hero.getByRole('complementary');
				const overflow = () => page.evaluate(() => document.documentElement.scrollWidth);
				await expect(sidebar).toHaveCount(1);
				await expect(hero.locator('.stage-view button')).toHaveCount(0);
				await expectNoMeasurements(hero);
				expect(await overflow()).toBe(viewport.width);

				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 1 (+7 m)'));
				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 2 (+14 m)'));
				expect(await overflow()).toBe(viewport.width);

				await renderedChange(canvas, () => choose(page, 'Route', 'Gate → Quay'));
				await renderedChange(canvas, () => choose(page, 'Inspect', 'Edge · upper-deck'));
				await expect(sidebar.getByRole('status')).toContainText(
					'Edge upper-deck (walkway) · upper-entry ↔ upper-exit'
				);
				await choose(page, 'Route', 'Gate → Court');
				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Ground only'));
				await expect(sidebar.getByRole('status')).toHaveCount(0);
				await expect(page.getByRole('combobox', { name: 'Inspect', exact: true })).toHaveText(
					'None'
				);

				const options = page.getByRole('combobox', { name: 'Route', exact: true });
				await options.focus();
				await page.keyboard.press('Enter');
				await expect(page.getByRole('listbox')).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(page.getByRole('listbox')).toBeHidden();
				await expect(options).toBeFocused();

				const view = page.getByRole('radiogroup', { name: 'View', exact: true });
				await renderedChange(canvas, async () => {
					await view.getByRole('radio', { name: 'Iso' }).focus();
					await page.keyboard.press('ArrowRight');
				});
				await expect(view.getByRole('radio', { name: 'Plan' })).toBeChecked();
				await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
				expect(await overflow()).toBe(viewport.width);

				const enter = page.getByRole('button', { name: 'Enter fullscreen' });
				await enter.focus();
				await page.keyboard.press('Enter');
				const fullscreen = page.locator('.demo-shell:fullscreen');
				await expect(fullscreen.locator('canvas')).toHaveCount(1);
				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 1 (+7 m)'));
				await fullscreen.getByRole('button', { name: 'Exit fullscreen' }).click();
				await expect(enter).toBeFocused();

				await hero.screenshot({
					path: journeys.info().outputPath(`schematic-${viewport.width}-${colorScheme}.png`)
				});
				await expect(page.getByRole('link', { name: "The chapter's city" })).toHaveAttribute(
					'href',
					'/paths'
				);
			}
		);
	}
}

// Paths lays its network on the houses of the City chapter (#181). Only a browser shows that the
// layered picture draws in both themes and on a phone and that focus, walk and view restyle it.
for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(`layers /paths on the base city at ${viewport.width}px`, async ({ page }) => {
		journeys.setTimeout(150_000);
		await page.setViewportSize(viewport);
		await open(page, '/paths');
		const canvas = (await readyStages(page, 1)).first();
		const hero = page.getByRole('region', { name: 'Lanes, stairs and rail in the city' });
		await expect(canvas).toHaveAccessibleName(
			/^Lanes, station stairs and an elevated rail line in a city of (1\d|2\d|30) houses$/
		);
		await expect(hero.getByRole('complementary')).toHaveCount(1);
		await expect(hero.locator('.stage-view button')).toHaveCount(0);
		await expectNoMeasurements(hero);
		await expect(hero.getByRole('combobox', { name: 'Focus' })).toHaveText('Paths and rail');
		for (const theme of ['Light', 'Dark']) {
			await page.getByRole('radio', { name: theme, exact: true }).click();
			await expect(canvas).toHaveAttribute('data-stage-theme', theme.toLowerCase());
			expect(await distinctPixels(canvas)).toBe(true);
			await hero.screenshot({
				path: journeys.info().outputPath(`paths-${viewport.width}-${theme.toLowerCase()}.png`)
			});
		}
		await page.getByRole('radio', { name: 'Light', exact: true }).click();

		const show = hero.getByRole('radiogroup', { name: 'Show' });
		await renderedChange(canvas, () => show.getByRole('radio', { name: 'Station walk' }).click());
		await expect(canvas).toHaveAccessibleName(/^Walk from a house door to the station/);
		await hero.screenshot({
			path: journeys.info().outputPath(`paths-${viewport.width}-walk.png`)
		});
		await renderedChange(canvas, () => choose(page, 'Focus', 'All'));
		await renderedChange(canvas, () =>
			hero.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Plan' }).click()
		);
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await hero.screenshot({
			path: journeys.info().outputPath(`paths-${viewport.width}-plan.png`)
		});
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
		await expect(page.getByRole('link', { name: 'City and valley' })).toHaveAttribute(
			'href',
			'/paths/valley'
		);
	});
}

// Direct acceptance URLs on /paths/valley must activate after hydration instead of keeping the
// prerendered default town framing. Protects the preserved #63/#64 acceptance views.
journeys('applies /paths/valley acceptance query views after hydration', async ({ page }) => {
	await open(page, '/paths/valley');
	const defaultWidth = Number(
		await (await readyStages(page, 1)).first().getAttribute('data-stage-width')
	);

	await open(page, '/paths/valley?extent=valley');
	const valleyStage = (await readyStages(page, 1)).first();
	await expect(
		page.getByRole('radiogroup', { name: 'Extent' }).getByRole('radio', { name: 'Valley' })
	).toBeChecked();
	expect(Number(await valleyStage.getAttribute('data-stage-width'))).toBeGreaterThan(defaultWidth);

	await open(page, '/paths/valley?route=on&frame=route');
	const routeStage = (await readyStages(page, 1)).first();
	await expect(
		page
			.getByRole('radiogroup', { name: 'Portal to station route' })
			.getByRole('radio', { name: 'Show' })
	).toBeChecked();
	await expect(routeStage).toHaveAccessibleName(
		'Highlighted walking route from a parcel portal to a station'
	);
	await expectNoMeasurements(
		page.getByRole('region', { name: 'Walking network and elevated rail' })
	);
	const routeWidth = Number(await routeStage.getAttribute('data-stage-width'));

	await open(page, '/paths/valley?frame=dock');
	const dockStage = (await readyStages(page, 1)).first();
	const dockWidth = Number(await dockStage.getAttribute('data-stage-width'));
	expect(dockWidth).toBeLessThan(defaultWidth);

	await open(page, '/paths/valley?frame=crossing');
	const crossingStage = (await readyStages(page, 1)).first();
	const crossingWidth = Number(await crossingStage.getAttribute('data-stage-width'));
	expect(crossingWidth).toBeLessThan(defaultWidth);
	expect(new Set([defaultWidth, routeWidth, dockWidth, crossingWidth]).size).toBeGreaterThan(2);
});

async function saveSandbox(page: Page, filename: string) {
	const downloadEvent = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	const path = journeys.info().outputPath(filename);
	await (await downloadEvent).saveAs(path);
	return path;
}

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
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 }
	]) {
		journeys(
			`explains ${route} in three stills with one live stage at ${viewport.width}px`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				const readWorkers = await trackWorkers(page);
				await open(page, route);
				const hero = (await readyStages(page, 1)).first();
				const section = page.getByRole('region', { name: 'How it works' });
				const rows = section.getByRole('listitem');
				await expect(rows).toHaveCount(3);
				await expect(section.getByRole('heading', { level: 3 })).toHaveText([...titles]);

				// Out of reach the section is text only: no worker, no second stage.
				const top = await section.evaluate((element) => element.getBoundingClientRect().top);
				if (top > 2 * viewport.height) {
					await expect(section).toHaveAttribute('data-stills', 'idle');
					expect(await readWorkers()).toEqual([]);
					await expect(page.locator(everyStage)).toHaveCount(1);
				}

				await section.scrollIntoViewIfNeeded();
				await expect(section).toHaveAttribute('data-stills', 'ready', { timeout: 60_000 });
				expect(await readWorkers()).toHaveLength(1);
				const stills = section.getByRole('img');
				await expect(stills).toHaveCount(3);
				for (const still of await stills.all()) {
					await expect(still).toHaveAttribute('data-captures', '1');
					expect(await stillColors(still)).toBeGreaterThan(1);
				}
				const frames = section.locator('.stage-still');
				await expectStills(frames, ['still', 'still', 'still']);
				await expect(page.locator(everyStage)).toHaveCount(2);
				const stage = section.locator(everyStage);
				await expect(stage).toBeHidden();
				await section.screenshot({
					path: journeys
						.info()
						.outputPath(`explainers${route.replace('/', '-')}-${viewport.width}.png`)
				});

				// Parked, the stage renders nothing.
				const parked = Number(await stage.getAttribute('data-stage-frames'));
				await page.waitForTimeout(300);
				expect(Number(await stage.getAttribute('data-stage-frames'))).toBe(parked);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
					viewport.width
				);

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
				await section.screenshot({
					path: journeys
						.info()
						.outputPath(`explainers${route.replace('/', '-')}-${viewport.width}-dark.png`)
				});

				// The hero kept its own stage, and leaving the page with a parked stage is clean.
				await expect(hero).toHaveAttribute('data-stage-ready', 'true');
				await open(page, '/interface');
			}
		);
	}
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

// The graph panel is a node editor: a node added from the palette can be wired, edited and
// deleted, and its parameter reaches the picture (#297, #298, #299).
journeys('adds, wires, edits and deletes a node in the architecture graph', async ({ page }) => {
	const study = page.getByRole('region', { name: 'Module study' });
	await open(page, '/architecture/modules', study);
	const stage = (await readyStages(page, 1)).first();
	await page.getByRole('button', { name: 'Show graph' }).click();
	const graph = page.getByRole('region', { name: 'Architecture pipeline' }).last();
	const node = (name: string) => graph.getByRole('group', { name });
	await expect(node('Growth, grow-along-axis')).toBeVisible();

	await graph.getByRole('combobox', { name: 'Operation' }).click();
	await page.getByRole('option', { name: 'Growth', exact: true }).click();
	await graph.getByRole('button', { name: 'Add node' }).click();
	const added = node('Growth 2, grow-along-axis');
	await expect(added).toBeVisible();
	await expect(added.getByText('Feeds no result')).toBeVisible();
	// The new node sits right of the graph; the whole graph in view keeps every handle reachable.
	await graph.getByRole('button', { name: 'Fit graph' }).click();
	await page.waitForTimeout(500);

	const wire = async (from: Locator, to: Locator) => {
		const a = required(await from.boundingBox(), 'source handle');
		const b = required(await to.boundingBox(), 'target handle');
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
		await page.mouse.up();
	};
	const output = (group: Locator, port: string) =>
		group.getByLabel(`Output ${port}`, { exact: false });
	const input = (group: Locator, port: string) =>
		group.getByLabel(`Input ${port}`, { exact: false });

	// A wire of the wrong kind is refused with a reason.
	await wire(output(node('Address space, address-space'), 'site'), input(added, 'occupancy'));
	await expect(
		graph.getByRole('status').filter({ hasText: 'occupancy takes occupancy' })
	).toBeVisible();

	await wire(output(node('Address space, address-space'), 'site'), input(added, 'site'));
	await wire(output(node('occupancy, occupancy'), 'value'), input(added, 'occupancy'));
	await wire(output(added, 'occupancy'), input(node('Occupied site, occupied-site'), 'occupancy'));
	await expect(added.getByText('Feeds no result')).toHaveCount(0);
	await expect(node('Growth, grow-along-axis').getByText('Feeds no result')).toBeVisible();

	await added.click();
	const steps = graph.getByRole('slider', { name: 'Growth steps' });
	await expect(steps).toBeVisible();
	const before = await stage.screenshot();
	await steps.focus();
	for (let press = 0; press < 6; press++) await page.keyboard.press('ArrowRight');
	await page.keyboard.up('ArrowRight');
	await expect.poll(async () => (await stage.screenshot()).equals(before)).toBe(false);

	await graph.getByRole('button', { name: 'Delete selected node' }).click();
	await expect(added).toHaveCount(0);
	await expect(
		node('Occupied site, occupied-site').getByText('Required port has no writer')
	).toBeVisible();
	await expect.poll(() => distinctPixels(stage)).toBe(true);
});
