// These journeys protect the built site's routes, rendering and controls from browser integration
// failures that headless module tests cannot catch. Each test uses the public UI or rendered output.
// Production code must have a user-facing purpose independent of these tests.
import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { distinctPixels, journeys, open, readyStages } from './fixtures';

// SwiftShader can take more than 15 seconds to present the whole town after stage startup.
const townSwiftShaderTimeoutMs = 45_000;

const routes = [
	['/', 0],
	['/landscape', 1],
	['/city', 1],
	['/paths', 1],
	['/paths/valley', 1],
	['/supply', 1],
	['/architecture', 1],
	['/architecture?sheet=town', 1],
	['/architecture/structure', 1],
	['/architecture/dock-study', 1],
	['/surfaces', 1],
	['/interface', 0],
	['/blocks', 1],
	['/content', 0],
	['/story', 1],
	['/sandbox', 1],
	['/town', 1]
] as const;

// Each chapter must open and each stage must show a frame. This catches missing routes,
// client startup failures and blank frames that module tests cannot see. No app hooks are added.
for (const [route, count] of routes) {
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
					canvas.dataset.townFirstFrameHasCladding = String(
						(document.querySelector('.city-measurements')?.textContent ?? '').includes('Cladding')
					);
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
		if (route === '/town') {
			const townCanvas = stages.first();
			await expect(townCanvas).toHaveAttribute('data-town-first-frame-pending', 'true');
			await expect(townCanvas).toHaveAttribute('data-town-first-frame-has-cladding', 'false');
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
			await expect(page.locator('.city-measurements')).toContainText('Cladding');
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
		if (route === '/story') await expect(page.getByText(/^Sandbox handover/)).toBeVisible();
	});
}

const storyReview = process.env.CITY_STORY_REVIEW === '1';
const storyReviewDir =
	process.env.CITY_STORY_REVIEW_DIR ??
	new URL('../../_lokal/story-review/', import.meta.url).pathname;

async function storyShot(page: Page, name: string) {
	if (storyReview)
		await page.screenshot({ path: storyReviewDir + '/' + name + '.png', fullPage: true });
}

async function chooseStoryOption(page: Page, label: string, choice: string) {
	await page.getByRole('combobox', { name: label }).click();
	await page.getByRole('option', { name: choice, exact: true }).click();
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
				await open(page, '/story');
				const canvas = (await readyStages(page, 1)).first();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				const original = await canvas.elementHandle();
				const hero = page.getByRole('region', { name: 'Valley through time' });
				const date = hero.locator('.story-date');
				const years = hero.getByRole('radiogroup', { name: 'Valley year' });
				await expect(date).toHaveText('2030 Handover');
				await expect(hero.getByText(/^Sandbox handover/)).toBeVisible();
				await expect.poll(() => distinctPixels(canvas)).toBe(true);
				const frameWidth = await canvas.getAttribute('data-stage-width');
				if (viewport.width === 1440 || colorScheme === 'light') {
					await storyShot(
						page,
						`story-2030-${viewport.width === 1440 ? 'desktop' : 'mobile'}-${colorScheme}`
					);
				}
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
				const citation = page.getByRole('region', {
					name: 'Transformation of Tour Bois-le-Prêtre'
				});
				await expect(citation.getByRole('link')).toHaveCount(4);
				await expect(
					citation.getByRole('link', { name: '2021 Pritzker Architecture Prize' })
				).toBeVisible();
				await expect(citation).toContainText('Lacaton & Vassal with Frédéric Druot');
				const ids = citation.locator('code');
				await expect(ids).toHaveCount(2);
				await expect(ids.nth(0)).toContainText('"storey"');
				await expect(ids.nth(1)).toContainText('"storey"');
				expect(await ids.nth(0).textContent()).not.toBe(await ids.nth(1).textContent());
				await expect(citation.locator('dd').nth(0)).toContainText('· 1955');
				await expect(citation.locator('dd').nth(1)).toContainText('· 2030');
				await years.getByRole('radio', { name: '2030' }).press('Home');
				await expect(years.getByRole('radio', { name: '1955' })).toBeFocused();
				await expect(date).toContainText('First settlement');
			}
		);
	}
}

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
	await expect(slider).toHaveAttribute('aria-valuenow', '1');
	await hero.getByRole('button', { name: 'Play', exact: true }).click();
	await expect
		.poll(async () => Number(await slider.getAttribute('aria-valuenow')))
		.toBeGreaterThan(1);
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
			await expect(slider).toHaveAttribute('aria-valuenow', '1');
		}
		console.log(
			'Story timings (ms)',
			JSON.stringify({ scale, firstMs, ...metrics, stepMs, reverseMs })
		);
	}
});

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(
			`renders the /architecture massing operators at ${viewport.width}px in ${colorScheme} mode`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				await page.emulateMedia({ colorScheme });
				const fromMenu = viewport.width === 1440 && colorScheme === 'light';
				await open(page, fromMenu ? '/architecture' : '/architecture?sheet=massing');
				const canvas = (await readyStages(page, 1)).first();
				if (fromMenu) await renderedChange(canvas, () => choose(page, 'Show', 'Massing operators'));
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				const region = page.getByRole('region', { name: 'Massing operators' });
				const readCount = async (label: string) =>
					Number(
						await region
							.getByText(label, { exact: true })
							.locator('xpath=following-sibling::dd')
							.textContent()
					);
				const baseline = await readCount('Occupied storey cells');
				expect(baseline).toBeGreaterThan(0);
				await expect(canvas).toHaveAttribute('aria-label', 'Massing operators · Baseline');
				const frameWidth = await canvas.getAttribute('data-stage-width');
				if (fromMenu) await region.screenshot({ path: journeys.info().outputPath('baseline.png') });
				const variants = fromMenu
					? ['Setback', 'Porosity', 'Setback + Porosity']
					: ['Setback + Porosity'];
				for (const variant of variants) {
					await renderedChange(canvas, () => choose(page, 'Variant', variant));
					await expect(canvas).toHaveAttribute('aria-label', `Massing operators · ${variant}`);
					await expect(canvas).toHaveAttribute('data-stage-width', frameWidth ?? '');
					const count = await readCount('Occupied storey cells');
					expect(count).toBeGreaterThan(0);
					expect(count).toBeLessThan(baseline);
					if (variant.includes('Porosity')) {
						expect(await readCount('Terraces')).toBeGreaterThan(0);
						expect(await readCount('Pass-through voids')).toBeGreaterThan(0);
					}
					await expect.poll(() => distinctPixels(canvas)).toBe(true);
					await region.screenshot({
						path: journeys
							.info()
							.outputPath(
								(variant === 'Setback + Porosity' ? 'combined' : variant.toLowerCase()) + '.png'
							)
					});
				}
				const builds = await canvas.getAttribute('data-stage-drawable-builds');
				const packs = await canvas.getAttribute('data-stage-chunk-builds');
				const dissection = region.getByRole('radiogroup', { name: 'Dissection' });
				await renderedChange(canvas, () =>
					dissection.getByRole('radio', { name: 'Explode' }).click()
				);
				const gap = region.getByRole('slider', { name: 'Storey gap (m)' });
				await renderedChange(canvas, () => gap.press('End'));
				await expect(gap).toBeFocused();
				await expect.poll(() => distinctPixels(canvas)).toBe(true);
				await region.screenshot({ path: journeys.info().outputPath('exploded.png') });
				await renderedChange(canvas, () =>
					dissection.getByRole('radio', { name: 'Section' }).click()
				);
				await expect(canvas).toHaveAttribute('data-stage-width', frameWidth ?? '');
				const cut = region.getByRole('slider', { name: 'Cut depth (%)' });
				await expect.poll(() => distinctPixels(canvas)).toBe(true);
				await region.screenshot({ path: journeys.info().outputPath('section.png') });
				const fill = region.getByRole('radiogroup', { name: 'Fill' });
				await renderedChange(canvas, () =>
					fill.getByRole('radio', { name: 'Transparency' }).click()
				);
				await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
				await renderedChange(canvas, () => cut.press('ArrowRight'));
				await expect(cut).toHaveAttribute('aria-valuenow', '60');
				await region.screenshot({ path: journeys.info().outputPath('section-transparency.png') });
				await renderedChange(canvas, () =>
					dissection.getByRole('radio', { name: 'Assembled' }).click()
				);
				await renderedChange(canvas, () => fill.getByRole('radio', { name: 'Solid' }).click());
				await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
				await expect(canvas).toHaveAttribute('data-stage-chunk-builds', packs ?? '');
				const trigger = region.getByRole('combobox', { name: 'Variant' });
				await trigger.press('Enter');
				await expect(page.getByRole('listbox')).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(page.getByRole('listbox')).toHaveCount(0);
				await expect(trigger).toBeFocused();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
					viewport.width
				);
				await renderedChange(canvas, () => region.getByRole('radio', { name: 'Plan' }).click());
				if (fromMenu) await renderedChange(canvas, () => choose(page, 'Parcel', 'L'));
				await choose(page, 'Show', 'One house');
				await expect(region).toHaveCount(0);
				await expect(page.getByRole('combobox', { name: 'Style' })).toBeVisible();
			}
		);
	}
}

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(
			`renders the /architecture construction sheets at ${viewport.width}px in ${colorScheme} mode`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				await page.emulateMedia({ colorScheme });
				await open(page, '/architecture?sheet=house');
				const canvas = (await readyStages(page, 1)).first();
				const original = await canvas.elementHandle();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				await expect(page.getByRole('combobox', { name: 'Show' })).toHaveText('One house');
				for (const [title, metric, filename] of [
					['Face docking', 'Docked modules', 'docking'],
					['Supported frame', 'Plug-in rooms', 'frame'],
					['Elevated tubes', 'Walkway span', 'tubes'],
					['Spanned envelope', 'Surveyed canopy grips', 'envelope']
				]) {
					const frame = Number(await canvas.getAttribute('data-stage-frames'));
					await choose(page, 'Show', title);
					await expect.poll(() => new URL(page.url()).searchParams.get('sheet')).toBe(filename);
					const region = page.getByRole('region', { name: title, exact: true });
					await expect(region.getByText(metric, { exact: true })).toBeVisible();
					await expect
						.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
						.toBeGreaterThan(frame);
					await expect(canvas).toHaveAttribute('aria-label', title);
					await expect.poll(() => distinctPixels(canvas)).toBe(true);
					expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(
						true
					);
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
						viewport.width
					);
					if (filename === 'docking') {
						await expect(region.getByRole('link', { name: 'face docking study' })).toHaveAttribute(
							'href',
							'/architecture/dock-study'
						);
					}
					if (filename === 'frame') {
						await expect(region.getByRole('link', { name: 'structure study' })).toHaveAttribute(
							'href',
							'/architecture/structure'
						);
					}
					await page.screenshot({
						fullPage: true,
						path: journeys.info().outputPath(`${filename}.png`)
					});
					if (filename === 'tubes') {
						await expect(region.getByText('Concealed')).toBeVisible();
						const fill = region.getByRole('radiogroup', { name: 'Fill' });
						await renderedChange(canvas, () =>
							fill.getByRole('radio', { name: 'Transparency' }).click()
						);
						await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
						await expect(region.getByText('Visible', { exact: true })).toBeVisible();
						await page.screenshot({
							fullPage: true,
							path: journeys.info().outputPath('tubes-transparency.png')
						});
					}
				}

				if (viewport.width === 1440 && colorScheme === 'light') {
					const play = page.getByRole('button', { name: 'Play Membrane sag' });
					await renderedChange(canvas, () => play.click());
					await expect(canvas).toHaveAttribute('aria-label', 'Spanned canopy at zero sag');
					await expect(canvas).toHaveAttribute('aria-label', 'Spanned canopy with sag');
					await expect(page.getByText('sagRatio', { exact: true })).toBeVisible();
					await page.getByRole('button', { name: 'Stop Membrane sag' }).click();
					await expect(canvas).toHaveAttribute('aria-label', 'Spanned envelope');
				}
			}
		);
	}
}

async function choose(page: Page, control: string, option: string) {
	const trigger = page.getByRole('combobox', { name: control, exact: true });
	await trigger.click();
	await page.getByRole('option', { name: option, exact: true }).click();
	await expect(trigger).toHaveText(option);
}

const hideHud = { style: '.sandbox-hud { visibility: hidden !important; }' };

async function renderedChange(canvas: Locator, change: () => Promise<void>) {
	const before = await canvas.screenshot(hideHud);
	const frame = Number(await canvas.getAttribute('data-stage-frames'));
	await change();
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frame);
	await expect(canvas).toHaveAttribute('data-stage-ready', 'true');
	await expect.poll(async () => (await canvas.screenshot(hideHud)).equals(before)).toBe(false);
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
			const measurements = study.locator('dl');
			const model = study.getByRole('combobox', { name: 'Lattice model' });
			await model.focus();
			await model.press('Enter');
			await expect(page.getByRole('listbox', { name: 'Lattice model' })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(model).toBeFocused();

			async function studyFrame(name: string) {
				const counts = (await measurements.locator('dd').allTextContents()).map(Number);
				expect(counts[0]).toBeGreaterThan(0);
				expect(counts[1]).toBeGreaterThan(0);
				expect(counts[2]).toBe(counts[0]);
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

for (const width of [1440, 390]) {
	journeys(`compares supply states at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
		await open(page, '/supply');
		const hero = page.getByRole('region', { name: 'Sponge city comparison' });
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		const status = hero.getByRole('status');
		const condition = hero.getByRole('radiogroup', { name: 'Condition' });
		const measures = hero.getByRole('radiogroup', { name: 'Measures' });
		const dry = condition.getByRole('radio', { name: 'Dry', exact: true });
		const wet = condition.getByRole('radio', { name: 'Wet', exact: true });
		const without = measures.getByRole('radio', { name: 'Without sponge city', exact: true });
		const withSponge = measures.getByRole('radio', { name: 'With sponge city', exact: true });
		const transparency = hero.getByRole('switch', { name: 'Transparency' });

		for (const theme of ['Light', 'Dark']) {
			await page.getByRole('radio', { name: theme, exact: true }).click();
			await expect(canvas).toHaveAttribute('data-stage-theme', theme.toLowerCase());
			await expect(dry).toBeChecked();
			await expect(without).toBeChecked();
			await expect(status).toHaveText('Cistern · Shortage');

			const states = [
				[wet, 'Overflowing', 'wet-baseline'],
				[withSponge, 'Buffered', 'wet-sponge'],
				[dry, 'Buffer available', 'dry-sponge'],
				[without, 'Shortage', 'dry-baseline']
			] as const;
			for (const [option, label, frame] of states) {
				await renderedChange(canvas, () => option.click());
				await expect(option).toBeChecked();
				await expect(status).toHaveText(`Cistern · ${label}`);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
				await hero.screenshot({ path: journeys.info().outputPath(`${theme}-${frame}.png`) });
			}

			const legend = hero.getByText('Legend', { exact: true });
			await legend.click();
			await expect(hero.getByText('Housing', { exact: true })).toBeVisible();
			await renderedChange(canvas, () => transparency.click());
			await expect(transparency).toBeChecked();
			await expect(hero.getByText('Housing', { exact: true })).toHaveCount(0);
			await expect(hero.getByText('Water', { exact: true })).toBeVisible();
			await expect(hero.getByText('Power', { exact: true })).toBeVisible();
			await hero.screenshot({ path: journeys.info().outputPath(`${theme}-transparency.png`) });
			await renderedChange(canvas, () => transparency.click());
			await legend.click();
		}

		const controls = hero.getByText('Comparison controls', { exact: true });
		await controls.focus();
		await page.keyboard.press('Enter');
		await expect(condition).toBeHidden();
		await expect(status).toBeVisible();
		await page.keyboard.press('Enter');
		await expect(condition).toBeVisible();

		if (width === 1440) {
			const fullscreen = hero.getByRole('button', { name: 'Enter fullscreen' });
			await fullscreen.click();
			await expect(hero.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
			await expect(transparency).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(fullscreen).toBeFocused();
		}

		await expect(page.locator('canvas')).toHaveCount(1);
		expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	});
}

for (const width of [1440, 390]) {
	journeys(`tracks supply component reuse at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
		await open(page, '/supply');
		const canvas = (await readyStages(page, 1)).first();
		const original = await canvas.elementHandle();
		const pictures = page.getByRole('radiogroup', { name: 'Picture', exact: true });
		const sponge = pictures.getByRole('radio', { name: 'Sponge city', exact: true });
		const reuse = pictures.getByRole('radio', { name: 'Component reuse', exact: true });
		const hero = page.getByRole('region', { name: 'Component reuse chain' });
		const selector = hero.getByRole('radiogroup', { name: 'Reuse step' });
		const states = [
			['Deconstruction', 'Detached · Old shims exposed'],
			['Storage', 'Inspected · Tagged in the depot'],
			['Roadless transport', 'Secured in a rail cradle'],
			['Reinstallation', 'Seated · Flanges joined'],
			['Rejected', 'Fractured joint · Unsuitable for reinstallation · Raw material recovery']
		] as const;

		for (const theme of ['Light', 'Dark']) {
			await page.getByRole('radio', { name: theme, exact: true }).click();
			await expect(canvas).toHaveAttribute('data-stage-theme', theme.toLowerCase());
			await expect(sponge).toBeChecked();
			await renderedChange(canvas, () => reuse.click());
			await expect(reuse).toBeChecked();

			for (const [index, [step, condition]] of states.entries()) {
				const radio = selector.getByRole('radio', { name: step, exact: true });
				if (step === 'Storage') {
					await renderedChange(canvas, async () => {
						await selector.getByRole('radio', { name: 'Deconstruction' }).focus();
						await page.keyboard.press('ArrowRight');
					});
					await expect(radio).toBeFocused();
				} else if (index > 0) {
					await renderedChange(canvas, () => radio.click());
				}

				const component =
					step === 'Rejected' ? 'component/bay-09 · 1,380 kg' : 'component/bay-04 · 1,420 kg';
				const metadata = `${component} · ${condition} · ${step}`;
				await expect(radio).toBeChecked();
				await expect(hero.getByRole('status')).toHaveText(metadata);
				await expect(canvas).toHaveAttribute('aria-label', `Precast façade bay · ${metadata}`);
				await expect(page.locator('canvas')).toHaveCount(1);
				expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(
					true
				);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
				await hero.screenshot({
					path: journeys
						.info()
						.outputPath(`${theme}-${step.toLowerCase().replaceAll(' ', '-')}.png`)
				});
			}

			await selector.getByRole('radio', { name: 'Deconstruction' }).click();
			await renderedChange(canvas, () => sponge.click());
			await expect(page.getByRole('status')).toHaveText('Cistern · Shortage');
		}
	});
}

journeys('opens the supply reuse picture directly', async ({ page }) => {
	await open(page, '/supply?picture=reuse');
	await readyStages(page, 1);
	const hero = page.getByRole('region', { name: 'Component reuse chain' });
	await expect(hero.getByRole('radio', { name: 'Component reuse' })).toBeChecked();
	await expect(hero.getByRole('radio', { name: 'Deconstruction' })).toBeChecked();
});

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
	expect(html).not.toContain('data-generation-ms');
	expect(html).not.toContain('Water share');
	expect(html).toContain('Landscape API parameters');

	await page.addInitScript(() => {
		const OriginalWorker = window.Worker;
		const sent: { revision: number; job: string; input: { runoff: number } }[] = [];
		const replies = new Map<number, () => void>();
		class HeldWorker extends OriginalWorker {
			constructor(url: string | URL, options?: WorkerOptions) {
				super(url, options);
				Object.defineProperty(this, 'onmessage', {
					set: (handler: Worker['onmessage']) => {
						this.addEventListener('message', (event) => {
							if (sent.length === 1) handler?.call(this, event);
							else replies.set(sent.length, () => handler?.call(this, event));
						});
					}
				});
			}

			override postMessage(job: (typeof sent)[number]) {
				sent.push(job);
				super.postMessage(job);
			}
		}
		window.Worker = HeldWorker;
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
	await expect(page.getByRole('group', { name: 'Measurements' })).toContainText('Water share');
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
				job: string;
				input: { runoff: number };
			}[];
			return sent.map(({ revision, job, input }) => ({
				revision,
				job,
				runoff: Number(input.runoff.toFixed(2))
			}));
		});
	await expect.poll(requests).toHaveLength(2);
	const [first, second] = await requests();
	expect(first).toEqual({ revision: 1, job: 'preset', runoff: initial });
	expect(second.job).toBe('standard');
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
		.toEqual([first, second, { revision: 5, job: 'standard', runoff: last }]);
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
		await expect(page.getByRole('combobox', { name: 'Preset' })).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('button', { name: 'Enter fullscreen' })).toBeInViewport({
			ratio: 1
		});
		const inspector = hero.getByRole('group', { name: 'Inspector', exact: true });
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

		await hero.getByRole('tab', { name: 'Code', exact: true }).click();
		const source = hero.getByRole('region', { name: 'Preset source' });
		await expect(source.locator('.cm-content')).toBeVisible();
		await expect(canvas).toBeInViewport({ ratio: 1 });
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
		await expect(page.locator('canvas')).toHaveCount(1);
		expect(await original.evaluate((element) => element === document.querySelector('canvas'))).toBe(
			true
		);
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
	await expect(page.locator('.demo-shell:fullscreen .demo-toolbar')).toBeInViewport();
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
	await expect(page.locator('.demo-shell:fullscreen .demo-toolbar')).toBeInViewport();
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
		const readings = hero.getByRole('group', { name: 'Measurements' });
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
		const codeWorkers = () => workers.filter((url) => /\/code\.worker[.-]/.test(url));

		await expect(preset).toHaveText('Valley overview');
		await expect(readings).toContainText('Relief');
		await expect(readings).toContainText('Water share');
		await expect(readings).toContainText('Lake area');
		await expect(readings.locator('div').filter({ hasText: 'Valley length' })).toHaveText(
			/Valley length\s*[\d,.]+\.\d{3}\s*km/
		);
		await expect(readings.locator('div').filter({ hasText: 'Median river width' })).toHaveText(
			/Median river width\s*[\d,]+\s*m/
		);
		for (const attribute of ['data-generation-ms', 'data-projection-ms', 'data-triangles']) {
			await expect(hero).toHaveAttribute(attribute, /^\d/);
		}
		const reference = page.getByRole('table', { name: 'Landscape API parameters' });
		for (const name of ['seed', 'sinuosity', 'relief', 'runoff', 'view']) {
			await expect(reference.getByRole('rowheader', { name, exact: true })).toBeVisible();
		}

		await choose(page, 'Preset', 'River meander');
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await expect(canvas).toHaveAttribute('data-stage-drawables', '1');
		await expect(readings).toContainText('Measured sinuosity');
		await expect(readings).toContainText('River length');
		expect(await distinctPixels(canvas)).toBe(true);
		await choose(page, 'Preset', 'Relief and contours');
		await expect(canvas).toHaveAttribute('data-stage-view', 'iso');
		await expect(canvas).toHaveAttribute('data-stage-drawables', '2');
		await expect(readings).toContainText('Contour interval');
		await choose(page, 'Preset', 'Tributary and side-lake');
		await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
		await expect(readings).toContainText('Lake area');
		await expect(hero.getByText('Seed 42', { exact: true })).toBeVisible();
		await expect(hero.getByRole('slider', { name: 'Relief (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1'
		);
		expect(fetched(editorAsset)).toBe(false);
		expect(fetched(clientAsset)).toBe(false);
		expect(requested.some((url) => /\/code\.worker[.-]/.test(url))).toBe(false);
		expect(codeWorkers()).toEqual([]);
		await expect(hero.locator('.cm-editor')).toHaveCount(0);

		const builds = Number(await canvas.getAttribute('data-stage-drawable-builds'));
		const panels = hero.getByRole('tablist', { name: 'Demo panel' });
		const codeTab = panels.getByRole('tab', { name: 'Code', exact: true });
		const inspectorTab = panels.getByRole('tab', { name: 'Inspector', exact: true });
		await expect(inspectorTab).toHaveAttribute('aria-selected', 'true');
		await codeTab.click();
		const source = hero.getByRole('region', { name: 'Preset source' });
		const content = source.locator('.cm-content');
		await expect(content).toBeVisible();
		await expect(content).toContainText('sideLake');
		expect(fetched(editorAsset)).toBe(true);
		expect(fetched(clientAsset)).toBe(false);
		expect(codeWorkers()).toEqual([]);
		const original = await readFile(
			new URL('../../src/routes/landscape/presets/side-lake.ts', import.meta.url),
			'utf8'
		);
		await content.fill(
			original.replace(
				"return { kind: 'request', input }",
				"return { kind: 'request', input: { ...input, runoff: 1.5 } }"
			)
		);
		await expect
			.poll(async () => Number(await canvas.getAttribute('data-stage-drawable-builds')))
			.toBeGreaterThan(builds);
		expect(codeWorkers()).toHaveLength(1);
		expect(fetched(clientAsset)).toBe(true);
		await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
		await expect(hero.locator('canvas')).toHaveCount(1);
		// The stage keeps its place and the side column holds the editor beside it.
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
		await expect(content).toContainText('runoff: 1.5');
		const editedBuilds = Number(await canvas.getAttribute('data-stage-drawable-builds'));
		await content.fill(
			original.replace(
				"return { kind: 'request', input }",
				"return { kind: 'request', input: { ...input, runoff: 1.3 } }"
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
		await codeTab.click();
		await expect(content).toContainText('runoff: 1.3');
		await content.fill('export default (');
		await expect(source.getByLabel('Code diagnostics')).toBeVisible();
		await inspectorTab.click();
		await expect(reset).toBeVisible();
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1.3'
		);
		await reset.focus();
		await expect(reset).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(hero.getByRole('group', { name: 'Inspector', exact: true })).toBeFocused();
		await expect(reset).toHaveCount(0);
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1'
		);
		await codeTab.click();
		await expect(content).toContainText("return { kind: 'request', input }");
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
	const lake = hero
		.getByRole('group', { name: 'Measurements' })
		.getByText('Lake area')
		.locator('..');
	await expect(lake).toContainText(/(?:[1-9]\d*\.\d+|0\.\d*[1-9])\s*km²/);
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
		const tab = page.getByRole('tab', { name: step, exact: true });
		await renderedChange(canvas, () => tab.click());
		await expect(tab).toHaveAttribute('aria-selected', 'true');
		await expect(canvas).toHaveAccessibleName(label);
	}
	await renderedChange(canvas, () => choose(page, 'Focus', 'Parcels'));
	await expect(canvas).toHaveAccessibleName(
		'City plan showing pedestrian lanes, bridges and holdings'
	);
});

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	journeys(
		`keeps the city hero and fullscreen HUD usable at ${viewport.width}px`,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			await page.emulateMedia({ colorScheme: viewport.width === 390 ? 'dark' : 'light' });
			await open(page, '/city?seed=42&step=01');
			const canvas = (await readyStages(page, 1)).first();
			const hero = page.locator('.city-hero');
			const tabs = hero.getByRole('tablist', { name: 'City steps' });
			const plan = tabs.getByRole('tab', { name: 'Plan', exact: true });
			const lattice = tabs.getByRole('tab', { name: 'Lattice', exact: true });
			const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
			const exit = hero.getByRole('button', { name: 'Exit fullscreen' });
			const focus = hero.getByRole('combobox', { name: 'Focus', exact: true });
			const disclosure = page.locator('.city-specialist-panel > summary');
			const terrainSliders = ['Meander', 'Relief', 'Runoff'].map((name) =>
				page.getByRole('slider', { name, exact: true })
			);
			const profile = page.getByRole('radiogroup', { name: 'Profile' });
			const view = hero.getByRole('radiogroup', { name: 'View' });
			const overflow = () => page.evaluate(() => document.documentElement.scrollWidth);

			for (const control of [
				canvas,
				tabs,
				hero.getByRole('combobox', { name: 'Plan grid' }),
				focus,
				view,
				enter
			]) {
				await expect(control).toBeInViewport({ ratio: 1 });
			}
			expect((await canvas.boundingBox())?.width).toBeGreaterThan(viewport.width * 0.85);
			expect(await overflow()).toBe(viewport.width);
			expect(await page.evaluate(() => scrollY)).toBe(0);
			await expect(plan).toHaveAttribute('aria-selected', 'true');
			for (const slider of terrainSliders) await expect(slider).toBeHidden();
			await disclosure.click();
			for (const slider of terrainSliders) await expect(slider).toBeVisible();
			await expect(profile).toHaveCount(0);
			await tabs.getByRole('tab', { name: 'Districts' }).click();
			await expect(profile.getByRole('radio', { name: 'Auto' })).toBeChecked();
			await profile.getByRole('radio', { name: 'True scale' }).click();
			await expect(profile.getByRole('radio', { name: 'True scale' })).toBeChecked();
			await disclosure.click();
			for (const slider of terrainSliders) await expect(slider).toBeHidden();
			await expect(profile).toBeHidden();
			await lattice.click();
			await page.evaluate(() => window.scrollTo(0, 0));
			await expect(hero.getByRole('combobox', { name: 'Lattice' })).toBeInViewport({ ratio: 1 });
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
				await expect(page.locator('canvas')).toHaveCount(1);
				expect(
					await original.evaluate((element) => element === document.querySelector('canvas'))
				).toBe(true);
				await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
				await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
			}

			const fullscreen = hero.locator('.chapter-viewer:fullscreen');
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
			const hudBox = await fullscreen.locator('.chapter-viewer-hud').boundingBox();
			if (!canvasBox || !hudBox) throw new Error('Expected fullscreen canvas and HUD boxes');
			expect(hudBox.x).toBeGreaterThan(canvasBox.x);
			expect(hudBox.x + hudBox.width).toBeLessThan(canvasBox.x + canvasBox.width);
			expect(hudBox.y).toBeGreaterThan(canvasBox.y + canvasBox.height / 2);
			expect(hudBox.y + hudBox.height).toBeLessThan(canvasBox.y + canvasBox.height);
			await expectStageIdle(page, canvas);

			await choose(page, 'Focus', 'Parcels');
			await choose(page, 'Focus', 'All');
			before = await frames();
			await exit.click();
			await expect(enter).toBeFocused();
			await expect(fullscreen).toHaveCount(0);
			await expectSameStage(before);
			await expectStageIdle(page, canvas);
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

journeys('commits city geometry sliders and previews taper live', async ({ page }) => {
	await open(page, '/city?step=04&seed=42&city=1000&height=21&complexity=0&taper=-1');
	const canvas = (await readyStages(page, 1)).first();
	const paint = () => page.screenshot();
	const stageCount = async (name: 'builds' | 'drawable-builds' | 'frames') =>
		Number(await canvas.getAttribute(`data-stage-${name}`));
	const inputs = [
		{ label: 'City size', values: ['1600', '2800', '3800'] },
		{ label: 'Height', values: ['35', '49', '63'] },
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

	const size = page.getByRole('slider', { name: 'City size', exact: true });
	const builds = await stageCount('drawable-builds');
	await size.press('ArrowRight');
	await expect(readout(size)).toHaveText('4000');
	await expect.poll(() => stageCount('drawable-builds')).toBeGreaterThan(builds);

	const citySummary = async () => {
		const measurements = await page.locator('.city-measurements').innerText();
		const focus = page.getByRole('combobox', { name: 'Focus', exact: true });
		await focus.click();
		await expect(page.getByRole('option', { name: 'Parcels', exact: true })).toBeVisible();
		const choices = await page.getByRole('option').allTextContents();
		await page.keyboard.press('Escape');
		return { measurements, choices, active: await focus.innerText() };
	};
	const committed = await citySummary();
	await open(page, '/city?step=04&seed=42&city=4000&height=63&complexity=0.5&taper=0');
	await readyStages(page, 1);
	expect(await citySummary()).toEqual(committed);
	for (const { label, values } of inputs.slice(1)) {
		await expect(readout(page.getByRole('slider', { name: label, exact: true }))).toHaveText(
			values[values.length - 1]
		);
	}
	await expect(readout(size)).toHaveText('4000');

	await page.getByRole('link', { name: 'City', exact: true }).click();
	await expect(page).toHaveURL(/\/city$/);
	for (const [label, value] of [
		['City size', '1800'],
		['Height', '105'],
		['Complexity', '0.35']
	]) {
		await expect(readout(page.getByRole('slider', { name: label, exact: true }))).toHaveText(value);
	}
});

journeys('changes the surface plate level and transparency on one stage', async ({ page }) => {
	await open(page, '/surfaces');
	const canvas = (await readyStages(page, 1)).first();
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Material specimens' });
	const specimen = hero.getByRole('radiogroup', { name: 'Specimen' });
	const body = specimen.getByRole('radio', { name: 'Body', exact: true });
	const plates = specimen.getByRole('radio', { name: 'Plates', exact: true });
	const level = hero.getByRole('radiogroup', { name: 'Level' });
	const plain = level.getByRole('radio', { name: 'Plain', exact: true });
	const transparency = hero.getByRole('switch', { name: 'Transparency' });
	const triangles = hero.getByRole('status');
	const builds = () => canvas.getAttribute('data-stage-drawable-builds');

	async function expectSameCanvas() {
		await expect(page.locator('canvas')).toHaveCount(1);
		expect(await original.evaluate((element) => element === document.querySelector('canvas'))).toBe(
			true
		);
	}

	async function checkTransparency() {
		const beforeDisplay = await builds();
		for (const display of ['transparency', 'normal']) {
			await transparency.click();
			await expect(transparency).toHaveAttribute(
				'aria-checked',
				String(display === 'transparency')
			);
			await expect(canvas).toHaveAttribute('data-stage-display', display);
			await expect(canvas).toHaveAttribute('data-stage-drawable-builds', beforeDisplay ?? '');
			await expectSameCanvas();
		}
	}

	await expect(body).toBeChecked();
	await expect(triangles).toHaveText(/^Body /);
	await renderedChange(canvas, () => choose(page, 'Walls', 'Stripe laminate'));
	await checkTransparency();
	const module = hero.getByRole('slider', { name: 'Pattern scale' });
	await module.press('ArrowRight');
	await expect(module).toHaveAttribute('aria-valuenow', '1.25');
	await renderedChange(canvas, () => plates.click());
	await expect(plates).toBeChecked();
	await expect(page).toHaveURL(/\?specimen=board$/);
	await expect(module).toHaveAttribute('aria-valuenow', '1.25');
	await expect(canvas).toHaveAttribute('aria-label', /^Sample plates:/);
	await expectSameCanvas();

	const before = await triangles.textContent();
	const beforeLevel = Number(await builds());
	await plain.click();
	await expect(plain).toBeChecked();
	await expect(triangles).not.toHaveText(before ?? '');
	await expect.poll(async () => Number(await builds())).toBeGreaterThan(beforeLevel);
	await expectSameCanvas();
	await checkTransparency();

	await renderedChange(canvas, () => body.click());
	await expect(body).toBeChecked();
	await expect(plain).toBeChecked();
	await expect(canvas).toHaveAttribute('aria-label', /^Stripe laminate library model/);
	await expect(triangles).toHaveText(/^Body /);
	await expectSameCanvas();
});

journeys('hydrates /surfaces capture URLs for both specimens', async ({ page }) => {
	await open(page, '/surfaces?specimen=board&show=stripe&level=mid');
	let canvas = (await readyStages(page, 1)).first();
	await expect(canvas).toHaveAttribute('aria-label', 'Sample plates: Stripe laminate');
	await expect(page.getByRole('radio', { name: 'Plates', exact: true })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Mid', exact: true })).toBeChecked();
	await expect(page.getByRole('combobox', { name: 'Walls' })).toHaveCount(0);

	await open(page, '/surfaces?specimen=body&body=stripe');
	canvas = (await readyStages(page, 1)).first();
	await expect(canvas).toHaveAttribute('aria-label', /^Stripe laminate library model/);
	await expect(page.getByRole('radio', { name: 'Body', exact: true })).toBeChecked();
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
	await expect(page.getByRole('slider', { name: 'Pattern scale' })).toHaveAttribute(
		'aria-valuenow',
		'1.5'
	);
	await expect(page.getByRole('slider', { name: 'Seed' })).toHaveAttribute('aria-valuenow', '42');
	await page.getByRole('radio', { name: 'Body', exact: true }).click();
	await expect(canvas).toHaveAttribute('aria-label', /^Cork library model/);
	const search = new URL(page.url()).searchParams;
	search.delete('specimen');
	expect(search.toString()).toBe(new URL(capture, page.url()).searchParams.toString());

	await page.getByRole('radio', { name: 'Plates', exact: true }).click();
	const level = page.getByRole('radiogroup', { name: 'Level' });
	await expect(level.getByRole('radio', { checked: true })).toHaveCount(0);
	const far = level.getByRole('radio', { name: 'Far', exact: true });
	await far.click();
	await expect(far).toBeChecked();
	await expect(canvas).toHaveAttribute('aria-label', 'Sample plates: Stripe laminate');
});

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const colorScheme of ['light', 'dark'] as const) {
		journeys(
			`keeps the /surfaces HUD usable at ${viewport.width}px in ${colorScheme} mode`,
			async ({ page }) => {
				await page.setViewportSize(viewport);
				await page.emulateMedia({ colorScheme });
				await open(page, '/surfaces');
				const canvas = (await readyStages(page, 1)).first();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				const hero = page.getByRole('region', { name: 'Material specimens' });
				const hud = hero.locator('.chapter-viewer-hud');
				const enter = hud.getByRole('button', { name: 'Enter fullscreen' });
				const exit = hud.getByRole('button', { name: 'Exit fullscreen' });
				const body = hud.getByRole('radio', { name: 'Body', exact: true });
				const plates = hud.getByRole('radio', { name: 'Plates', exact: true });
				const walls = hud.getByRole('combobox', { name: 'Walls' });
				const width = () => page.evaluate(() => document.documentElement.scrollWidth);

				for (const control of [canvas, hud, enter, hero.getByRole('status')])
					await expect(control).toBeInViewport({ ratio: 1 });
				expect(await width()).toBe(viewport.width);
				await plates.click();
				await expect(walls).toBeHidden();
				await expect(hud).toBeInViewport({ ratio: 1 });
				expect(await width()).toBe(viewport.width);

				const original = await canvas.elementHandle();
				const fullscreen = hero.locator('.chapter-viewer:fullscreen');
				await enter.click();
				await expect(fullscreen.locator('canvas')).toHaveCount(1);
				// Headless Chromium initially enters fullscreen at its virtual display size.
				await page.setViewportSize(viewport);
				await expect
					.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight })))
					.toEqual(viewport);
				await body.click();
				await choose(page, 'Walls', 'Perforated sheet');
				await expect(fullscreen.getByRole('radiogroup', { name: 'Level' })).toBeInViewport({
					ratio: 1
				});
				await expect(exit).toBeInViewport({ ratio: 1 });
				const hudBox = await hud.boundingBox();
				if (!hudBox) throw new Error('Expected a fullscreen HUD');
				expect(hudBox.x).toBeGreaterThan(0);
				expect(hudBox.x + hudBox.width).toBeLessThan(viewport.width);
				expect(hudBox.y).toBeGreaterThan(viewport.height / 2);
				expect(hudBox.y + hudBox.height).toBeLessThan(viewport.height);
				expect(await width()).toBe(viewport.width);

				await page.keyboard.press('Escape');
				await expect(fullscreen).toHaveCount(0);
				await expect(enter).toBeFocused();
				await expect(walls).toHaveText('Perforated sheet');
				await expect(page.locator('canvas')).toHaveCount(1);
				expect(
					await original.evaluate((element) => element === document.querySelector('canvas'))
				).toBe(true);
				expect(await width()).toBe(viewport.width);
			}
		);
	}
}

// Filtering must show the selected specimen kind and reset must restore the complete list.
// This catches stale results that the asset registry's tests cannot detect. No hooks are added.
journeys('filters the specimen list and restores all assets', async ({ page }) => {
	await open(page, '/blocks');
	const specimens = page
		.getByRole('list', { name: 'Specimens' })
		.getByRole('listitem')
		.filter({ visible: true });
	const all = await specimens.allInnerTexts();
	expect(all.length).toBeGreaterThan(1);
	await choose(page, 'Asset kind', 'Houses');
	const houses = await specimens.allInnerTexts();
	expect(houses.length).toBeGreaterThan(0);
	expect(houses.length).toBeLessThan(all.length);
	for (const item of houses) expect(item).toMatch(/\bhouse\/\S+/);
	await choose(page, 'Asset kind', 'Parks');
	await expect(specimens).toHaveText([/Grove.*park\/grove/s]);
	const canvas = (await readyStages(page, 1)).first();
	await renderedChange(canvas, () => choose(page, 'Asset kind', 'Sculptures'));
	const sculptures = [
		/sculpture\/portal-arch/,
		/sculpture\/cantilever-totem/,
		/sculpture\/plaza-canopy/
	];
	await expect(specimens).toHaveText(sculptures);
	const builds = await canvas.getAttribute('data-stage-drawable-builds');
	for (const level of ['Pencil', 'Transparent', 'Normal']) {
		await renderedChange(canvas, () => choose(page, 'Display level', level));
		await expect(specimens).toHaveText(sculptures);
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', builds ?? '');
	}
	await renderedChange(canvas, () => choose(page, 'Asset kind', 'All kinds'));
	await expect(specimens).toHaveText(all, { useInnerText: true });
});

// The browser's save must carry the same revisions as the Bun default-town contract.
journeys('saves the default town with engine-portable revisions', async ({ page }) => {
	await open(page, '/sandbox');
	await readyStages(page, 1);
	const saved = await saveSandbox(page, 'sandbox.json');
	expect(JSON.parse(await readFile(saved, 'utf8')).world).toMatchObject({
		terrainRevision: '["valley",4,1201,{"sinuosity":1.15,"relief":0,"runoff":1}]',
		topologyRevision: 'd3105d77feae7d2f',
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
		await stage.screenshot({ path: journeys.info().outputPath('sandbox-desktop.png') });
	}
);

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
	const beforePaint = await canvas.screenshot(hideHud);
	await stroke();
	await expect.poll(placements).toBeGreaterThan(0);
	await expect(page.getByRole('status')).toContainText(/\b[1-9]\d* houses? placed\b/);
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	// Park the pointer off the canvas so the hover contour clears before comparing drawn houses.
	await page.mouse.move(0, 0);
	await expect.poll(async () => (await canvas.screenshot(hideHud)).equals(beforePaint)).toBe(false);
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

		await page.getByRole('radio', { name: '3D', exact: true }).click();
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
		await page.getByRole('radio', { name: '3D', exact: true }).click();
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
	await open(page, '/town');
	await expect(page.getByRole('status')).toHaveCount(0, { timeout: 60_000 });
	const canvas = (await readyStages(page, 1)).first();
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
		await town.screenshot({ path: info.outputPath('grown-town.png') });
		await open(page, '/paths/valley?route=on&frame=route');
		const valley = (await readyStages(page, 1)).first();
		await expect(page.getByRole('combobox', { name: 'Walkway level' })).toHaveCount(0);
		await expect(page.locator('.city-measurements')).toContainText('Station docks');
		await expect(page.locator('.city-measurements')).toContainText('Route');
		await expect.poll(() => distinctPixels(valley)).toBe(true);
		await valley.screenshot({ path: info.outputPath('valley-station-route.png') });

		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		await page
			.getByRole('radiogroup', { name: 'View' })
			.getByRole('radio', { name: 'Plan' })
			.click();
		await expect(valley).toHaveAttribute('data-stage-view', 'plan');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await valley.screenshot({ path: info.outputPath('valley-mobile.png') });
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
				await open(page, '/paths');
				await expect(page.locator('canvas[data-stage-ready="true"]')).toBeVisible({
					timeout: 5_000
				});
				const canvas = (await readyStages(page, 1)).first();
				await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
				expect(await distinctPixels(canvas)).toBe(true);
				expect((await canvas.boundingBox())?.width).toBeGreaterThan(viewport.width * 0.85);
				const overflow = () => page.evaluate(() => document.documentElement.scrollWidth);
				const metrics = page.locator('.paths-metrics dd');
				const ground = ['8', '8', '0', '162.4 m', '0 m', '0'];
				await expect(metrics).toHaveText(ground);
				expect(await overflow()).toBe(viewport.width);

				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 1 (+7 m)'));
				await expect(metrics).toHaveText(['10', '11', '3', '144 m', '7 m', '2']);
				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 2 (+14 m)'));
				await expect(metrics).toHaveText(['12', '14', '6', '124.3 m', '14 m', '2']);
				expect(await overflow()).toBe(viewport.width);

				await renderedChange(canvas, () => choose(page, 'Route', 'Gate → Quay'));
				await expect(metrics).toHaveText(['12', '14', '6', '138.1 m', '14 m', '2']);
				await renderedChange(canvas, () => choose(page, 'Inspect', 'Edge · upper-deck'));
				await expect(page.locator('.paths-inspection')).toContainText(
					'Edge upper-deck (walkway) · upper-entry ↔ upper-exit'
				);
				await choose(page, 'Route', 'Gate → Court');
				await renderedChange(canvas, () => choose(page, 'Walkway level', 'Ground only'));
				await expect(metrics).toHaveText(ground);
				await expect(page.locator('.paths-inspection')).toHaveCount(0);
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
				const fullscreen = page.locator('.chapter-viewer:fullscreen');
				await expect(fullscreen.locator('canvas')).toHaveCount(1);
				await choose(page, 'Walkway level', 'Level 1 (+7 m)');
				await fullscreen.getByRole('button', { name: 'Exit fullscreen' }).click();
				await expect(enter).toBeFocused();
				await expect(metrics).toHaveText(['10', '11', '3', '144 m', '7 m', '2']);

				await expect(page.getByRole('link', { name: 'City and valley demo' })).toHaveAttribute(
					'href',
					'/paths/valley'
				);
			}
		);
	}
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
	const routeStats = await page.locator('.city-measurements').innerText();
	expect(routeStats).toContain('Route');
	expect(routeStats).toContain('Climb');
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
