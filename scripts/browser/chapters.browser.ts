import { writeFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { required } from '../../src/lib/core/invariant';
import { rendererName } from './renderer';
import {
	capture,
	choose,
	distinctPixels,
	expectNoMeasurements,
	expectStageRests,
	journeys,
	open,
	openStage,
	readyStages,
	renderedChange,
	viewportWidth,
	unobstructedCanvas
} from './fixtures';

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

async function waitForStoryFrame(canvas: Locator, previous: string | null) {
	await expect.poll(() => canvas.getAttribute('data-stage-frames')).not.toBe(previous);
}

// In the default mobile handover view, this patch covers the ground lanes below the river
// and left of the rail line. At each geological epoch, look for leaked path ink anywhere.
const handoverLanes = { left: 0.24, top: 0.51, width: 0.1, height: 0.13 };
// Inset from the canvas edges so hairline top/bottom border rows cannot spoof visible terrain.
const storyInterior = { left: 0.05, top: 0.05, width: 0.9, height: 0.9 };

async function inspectStoryShot(canvas: Locator, png: Buffer, area?: typeof handoverLanes) {
	return canvas.evaluate(
		async (element, { base64, area, interior }) => {
			const countInteriorForeground = (pixels: Uint8ClampedArray) => {
				const bgR = pixels[0];
				const bgG = pixels[1];
				const bgB = pixels[2];
				let count = 0;
				for (let i = 4; i < pixels.length; i += 4) {
					if (
						Math.abs(pixels[i] - bgR) > 12 ||
						Math.abs(pixels[i + 1] - bgG) > 12 ||
						Math.abs(pixels[i + 2] - bgB) > 12
					)
						count++;
				}
				return count;
			};
			const countMatchingInk = (
				pixels: Uint8ClampedArray,
				inkRgb: readonly [number, number, number]
			) => {
				const [red, green, blue] = inkRgb;
				const channelTolerance = 8;
				let count = 0;
				for (let i = 0; i < pixels.length; i += 4) {
					const shade = pixels[i] / red;
					const matches =
						shade >= 0.55 &&
						pixels[i] <= red + channelTolerance &&
						Math.abs(pixels[i + 1] - shade * green) <= channelTolerance &&
						Math.abs(pixels[i + 2] - shade * blue) <= channelTolerance;
					if (matches) count++;
				}
				return count;
			};
			const image = await createImageBitmap(
				await (await fetch('data:image/png;base64,' + base64)).blob()
			);
			const { width, height } = image;
			const context = new OffscreenCanvas(width, height).getContext('2d');
			if (!context) throw new Error('Cannot decode the Story canvas');
			context.drawImage(image, 0, 0);
			image.close();
			const interiorPixels = countInteriorForeground(
				context.getImageData(
					Math.round(interior.left * width),
					Math.round(interior.top * height),
					Math.round(interior.width * width),
					Math.round(interior.height * height)
				).data
			);
			const hasVisibleContent = interiorPixels >= 100;
			const box = area ?? { left: 0, top: 0, width: 1, height: 1 };
			const { data } = context.getImageData(
				Math.round(box.left * width),
				Math.round(box.top * height),
				Math.round(box.width * width),
				Math.round(box.height * height)
			);
			const ink = getComputedStyle(element).getPropertyValue('--path').trim();
			if (!ink) throw new Error('Missing Story path ink');
			const swatch = new OffscreenCanvas(1, 1).getContext('2d');
			if (!swatch) throw new Error('Cannot decode the Story path ink');
			swatch.fillStyle = ink;
			swatch.fillRect(0, 0, 1, 1);
			const [red, green, blue] = swatch.getImageData(0, 0, 1, 1).data;
			// Compare with shaded path ink. The tolerance admits blended stroke pixels
			// while excluding the paper, water and other inks in the Story palette.
			return {
				hasVisibleContent,
				interiorPixels,
				pathPixels: countMatchingInk(data, [red, green, blue])
			};
		},
		{ base64: png.toString('base64'), area, interior: storyInterior }
	);
}

journeys('renders the /story timeline on mobile in dark mode', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	const colorScheme = 'dark';
	await page.setViewportSize(viewport);
	await page.emulateMedia({ colorScheme });
	const canvas = await openStage(page, '/story');
	await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Valley through time' });
	const date = hero.locator('.story-date');
	const years = hero.getByRole('radiogroup', { name: 'Valley year' });
	await expect(date).toHaveText('2030 Handover');
	await expect(hero.getByText(/^Sandbox handover/)).toBeVisible();
	await expect.poll(() => distinctPixels(canvas)).toBe(true);
	const frameWidth = await canvas.getAttribute('data-stage-width');
	await capture(hero, 'story-390-dark');
	await storyShot(page, 'story-2030-mobile-dark');
	if (storyReview) {
		for (const [label, size, scheme] of [
			['desktop-light', { width: 1366, height: 900 }, 'light'],
			['desktop-dark', { width: 1366, height: 900 }, 'dark'],
			['mobile-light', { width: 390, height: 844 }, 'light']
		] as const) {
			await page.setViewportSize(size);
			await page.emulateMedia({ colorScheme: scheme });
			await expect(canvas).toHaveAttribute('data-stage-theme', scheme);
			await storyShot(page, `story-2030-${label}`);
		}
		await page.setViewportSize(viewport);
		await page.emulateMedia({ colorScheme });
		await expect(canvas).toHaveAttribute('data-stage-theme', colorScheme);
	}

	const slider = hero.getByRole('slider', { name: 'Scrub events' });
	const handover = hero.getByText(/^Sandbox handover/);
	const chunkBuilds = await canvas.getAttribute('data-stage-chunk-builds');
	let foundingPosition = Infinity;
	let previousPosition = -1;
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

		await expect(canvas).toHaveAttribute('data-stage-chunk-builds', chunkBuilds ?? '');
		await expect(radio).toBeChecked();
		await expect(slider).toHaveAttribute('aria-valuetext', year);
		const position = Number(await slider.getAttribute('aria-valuenow'));
		expect(position).toBeGreaterThan(previousPosition);
		if (year === '1955') foundingPosition = position;
		previousPosition = position;
		if (year === '2030') await expect(handover).toBeVisible();
		else await expect(handover).toHaveCount(0);
		expect(await canvas.getAttribute('data-stage-width')).toBe(frameWidth);
		await expect(date).toHaveText(`${year} ${milestone}`);
		await date.scrollIntoViewIfNeeded();
		await expect(date).toBeInViewport({ ratio: 1 });
		await expect(canvas).toHaveAttribute('aria-label', `River valley in ${year} · ${milestone}`);
		expect(await date.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
		expect(await viewportWidth(page)).toBe(viewport.width);
		await expect.poll(() => distinctPixels(canvas)).toBe(true);
	}
	await expect(page.locator('canvas')).toHaveCount(1);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	await expect(page.getByText('Transformation of Tour Bois-le-Prêtre')).toHaveCount(0);
	const renderer = rendererName();
	let handoverImage: Buffer = Buffer.alloc(0);
	let handoverPixels = 0;
	let handoverInterior = 0;
	await expect
		.poll(async () => {
			const shot = await canvas.screenshot();
			const { hasVisibleContent, interiorPixels, pathPixels } = await inspectStoryShot(
				canvas,
				shot,
				handoverLanes
			);
			if (hasVisibleContent && pathPixels >= 20) {
				handoverImage = shot;
				handoverPixels = pathPixels;
				handoverInterior = interiorPixels;
			}
			return { hasVisibleContent, lanesVisible: pathPixels >= 20 };
		})
		.toEqual({ hasVisibleContent: true, lanesVisible: true });
	await writeFile(journeys.info().outputPath(`story-lanes-${renderer}-2030.png`), handoverImage);
	console.log(
		`Story walking-lane pixels at 2030 (lane area) = ${handoverPixels} (interior fg = ${handoverInterior})`
	);
	let earlierImage: Buffer | undefined;
	previousPosition = -1;
	for (const [year, epoch] of [
		['6200 BCE', 'Upland valley'],
		['2800 BCE', 'Widening channel'],
		['750', 'Floodplain']
	]) {
		await choose(page, 'Geological epoch', `${year} · ${epoch}`);
		await expect(date).toHaveText(`${year} ${epoch}`);
		await expect(years.getByRole('radio', { checked: true })).toHaveCount(0);
		await expect(slider).toHaveAttribute('aria-valuetext', year);
		const position = Number(await slider.getAttribute('aria-valuenow'));
		expect(position).toBeGreaterThan(previousPosition);
		expect(position).toBeLessThan(foundingPosition);
		previousPosition = position;
		await expect(handover).toHaveCount(0);

		let current: Buffer = Buffer.alloc(0);
		let epochPixels = -1;
		let epochInterior = 0;
		await expect
			.poll(async () => {
				const shot = await canvas.screenshot();
				const { hasVisibleContent, interiorPixels, pathPixels } = await inspectStoryShot(
					canvas,
					shot
				);
				const changedFromHandover = !shot.equals(handoverImage);
				const changedFromEarlier = !earlierImage || !shot.equals(earlierImage);
				current = shot;
				epochPixels = pathPixels;
				epochInterior = interiorPixels;
				return { hasVisibleContent, changedFromHandover, changedFromEarlier, pathPixels };
			})
			.toEqual({
				hasVisibleContent: true,
				changedFromHandover: true,
				changedFromEarlier: true,
				pathPixels: 0
			});
		await writeFile(
			journeys.info().outputPath(`story-lanes-${renderer}-${year.replace(' ', '-')}.png`),
			current
		);
		console.log(
			`Story walking-lane pixels at ${year} (full canvas) = ${epochPixels} (interior fg = ${epochInterior})`
		);
		earlierImage = current;
		expect(await viewportWidth(page)).toBe(viewport.width);
		if (epoch === 'Widening channel')
			await storyShot(page, `story-epoch-${viewport.width}-${colorScheme}`);
	}
	await years.getByRole('radio', { name: '2030' }).press('Home');
	await expect(years.getByRole('radio', { name: '1955' })).toBeFocused();
	await expect(date).toContainText('First settlement');
});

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

		const canvas = await openStage(page, '/story');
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
	const canvas = await openStage(page, '/story');
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Valley through time' });
	const slider = hero.getByRole('slider', { name: 'Scrub events' });
	const handover = hero.getByText(/^Sandbox handover/);
	await expect(handover).toBeVisible();
	await expect(hero.locator('.story-date')).toHaveText('2030 Handover');
	const before = await canvas.screenshot(unobstructedCanvas);

	const builds = await canvas.getAttribute('data-stage-builds');
	const drawableBuilds = await canvas.getAttribute('data-stage-drawable-builds');
	for (const mode of ['Explode', 'Section']) {
		await renderedChange(canvas, () => choose(page, 'Dissection', mode));
		await expect(canvas).toHaveAttribute('data-stage-builds', builds ?? '');
		await expect(canvas).toHaveAttribute('data-stage-drawable-builds', drawableBuilds ?? '');
	}
	await storyShot(page, 'story-explode-section');
	await choose(page, 'Dissection', 'Transparency');
	await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
	await expect(hero.getByText('Water service visible')).toBeVisible();
	await storyShot(page, 'story-transparency');
	await choose(page, 'Dissection', 'Assembled');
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
	expect((await canvas.screenshot(unobstructedCanvas)).equals(before)).toBe(true);
	await slider.press('Home');
	await expect(slider).toHaveAttribute('aria-valuenow', '0');
	await hero.getByRole('button', { name: 'Play', exact: true }).click();
	await expect
		.poll(async () => Number(await slider.getAttribute('aria-valuenow')))
		.toBeGreaterThan(0);
	await hero.getByRole('button', { name: 'Pause', exact: true }).click();
	const paused = await slider.getAttribute('aria-valuenow');
	await expectStageRests(page, canvas);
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
	expect((await canvas.screenshot(unobstructedCanvas)).equals(before)).toBe(false);
	await choose(page, 'Scale', 'Village');
	await choose(page, 'Scale', 'Metropolis');
	await choose(page, 'Plan family', 'Hex');
	await expect(handover).toBeVisible();
	await expect(slider).toHaveAttribute(
		'aria-valuenow',
		(await slider.getAttribute('aria-valuemax')) ?? ''
	);
	await expect(canvas).toHaveAttribute('aria-label', 'River valley in 2030 · Handover');
	await expect.poll(() => page.workers().length).toBe(0);
	await expect(page.locator('canvas')).toHaveCount(1);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	expect(await viewportWidth(page)).toBe(1440);
	await storyShot(page, 'story-new-city-metro');
});

journeys('streams the first playable story frame at every scale', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.addInitScript(() => {
		let measure = 'first';
		let before = '';
		function start(name: string) {
			measure = name;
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
			document.documentElement.dataset.storyTiming = measure;
			measure = '';
		}).observe(document, {
			subtree: true,
			attributes: true,
			attributeFilter: ['data-stage-frames']
		});
	});

	const canvas = await openStage(page, '/story');
	const root = page.locator('html');
	const city = page.getByRole('region', { name: 'Valley through time' });
	const handover = city.getByText(/^Sandbox handover/);
	const slider = city.getByRole('slider', { name: 'Scrub events' });

	const frameObserved = (kind: string) => expect(root).toHaveAttribute('data-story-timing', kind);

	for (const scale of ['2030 Handover', 'Village', 'Metropolis']) {
		if (scale !== '2030 Handover') await choose(page, 'Scale', scale);
		await frameObserved('first');
		await expect(handover).toBeVisible();
		const max = Number(await slider.getAttribute('aria-valuemax'));
		await expect(slider).toHaveAttribute('aria-valuenow', String(max));
		await expect(canvas).toHaveAttribute('aria-label', 'River valley in 2030 · Handover');
		await city.getByRole('button', { name: 'Step backward' }).click();
		await frameObserved('step');
		await expect(slider).toHaveAttribute('aria-valuenow', String(max - 1));
		await slider.press('Home');
		await frameObserved('reverse');
		await expect(slider).toHaveAttribute('aria-valuenow', '0');
	}
});

journeys('renders the /architecture massing operators on mobile', async ({ page }) => {
	const width = 390;
	const colorScheme = 'dark';
	await page.setViewportSize({ width, height: 900 });
	await page.emulateMedia({ colorScheme });
	const canvas = await openStage(page, '/architecture');
	await renderedChange(canvas, () => choose(page, 'Show', 'Massing operators'));
	const hero = page.getByRole('region', { name: 'Massing operators' });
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
	await capture(hero, 'massing');

	const trigger = hero.getByRole('combobox', { name: 'Variant' });
	await trigger.press('Enter');
	await expect(page.getByRole('listbox')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
	expect(await viewportWidth(page)).toBe(width);
	await open(page, '/architecture?sheet=massing');
	await expect(canvas).toHaveAccessibleName('Massing operators · Setback');
	await choose(page, 'Show', 'One house');
	await expect(hero).toHaveCount(0);
	await expect(page.getByRole('slider', { name: 'Height', exact: false })).toBeVisible();
});

journeys('renders the /architecture construction sheets on mobile', async ({ page }) => {
	const width = 390;
	const colorScheme = 'dark';
	await page.setViewportSize({ width, height: 900 });
	await page.emulateMedia({ colorScheme });
	const canvas = await openStage(page, '/architecture?sheet=house');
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
		await expect(canvas).toHaveAttribute('aria-label', label);
		await expect.poll(() => distinctPixels(canvas)).toBe(true);
		expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
		expect(await viewportWidth(page)).toBe(width);
		if (sheet === 'tubes') {
			await renderedChange(canvas, () => choose(page, 'Fill', 'Transparency'));
			await expect(canvas).toHaveAttribute('data-stage-display', 'transparency');
		}
		if (sheet === 'envelope') {
			await renderedChange(canvas, () => choose(page, 'Membrane sag', 'Zero sag'));
			await renderedChange(canvas, () => choose(page, 'Membrane sag', 'Deeper sag'));
		}
		await capture(hero, sheet);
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

journeys('restarts the City growth example with its original seed', async ({ page }) => {
	const canvas = await openStage(page, '/city?seed=42');
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const status = hero.getByRole('status').filter({ hasText: /holdings.*events/ });

	await page.getByRole('button', { name: 'Run growth example' }).click();
	await expect(status).toContainText('Complete', { timeout: 35_000 });
	const first = await canvas.screenshot({ ...unobstructedCanvas, animations: 'disabled' });

	await hero.getByRole('button', { name: 'Restart', exact: true }).click();
	await expect(hero.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
	await expect(status).toContainText('Complete', { timeout: 35_000 });
	await expect
		.poll(async () =>
			(await canvas.screenshot({ ...unobstructedCanvas, animations: 'disabled' })).equals(first)
		)
		.toBe(true);
});

journeys('streams and restarts City growth on mobile', async ({ page }) => {
	const width = 390;
	await page.setViewportSize({ width, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.addInitScript(() => {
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
					document.documentElement.dataset.growthBuffered = 'true';
				};
				this.addEventListener('message', hold);
				window.addEventListener(
					'release-city-growth',
					() => {
						this.removeEventListener('message', hold);
						for (const data of buffered) this.dispatchEvent(new MessageEvent('message', { data }));
					},
					{ once: true }
				);
			}
		};
	});

	await open(page, '/city');
	const root = page.locator('html');
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const canvas = (await readyStages(page, 1)).first();
	const original = await canvas.elementHandle();
	const start = async (label: string) => {
		const previous = await canvas.getAttribute('data-stage-frames');
		await page.getByRole('button', { name: label, exact: true }).click();
		await expect(canvas).toHaveAccessibleName(/^City growth in /);
		await waitForStoryFrame(canvas, previous);
	};
	const status = hero.getByRole('status').filter({ hasText: /holdings.*events/ });
	await start('Grow city');
	await expect(root).toHaveAttribute('data-growth-buffered', 'true');
	await expectStageRests(page, canvas);
	const founding = await status.textContent();
	await page.evaluate(() => window.dispatchEvent(new Event('release-city-growth')));
	await expect(status).not.toHaveText(founding ?? '');

	await start('Restart');
	await hero.getByRole('button', { name: 'Pause', exact: true }).click();
	await expect(hero.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
	const paused = await status.textContent();
	await expectStageRests(page, canvas);
	await expect(status).toHaveText(paused ?? '');
	const prior = await canvas.getAttribute('data-stage-frames');
	await hero.getByRole('button', { name: 'Resume', exact: true }).click();
	await waitForStoryFrame(canvas, prior);
	await expect(status).toContainText('Complete', { timeout: 35_000 });
	await expectStageRests(page, canvas);
	await expect
		.poll(() => page.workers().filter((worker) => worker.url().includes('growth')).length)
		.toBe(0);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	await expect.poll(() => distinctPixels(canvas)).toBe(true);
	await storyShot(page, `city-growth-${width}`);

	const table = page.getByRole('table').filter({ hasText: 'City size' });
	await expect(table.getByRole('row')).toHaveCount(14);
	await expect(table.getByRole('rowheader', { name: /sinuosity/ })).toBeVisible();
	const source = page.getByRole('region', { name: 'City growth TypeScript example' });
	await source.scrollIntoViewIfNeeded();
	await expect(source).toContainText('advanceCityGrowth');
	expect(await viewportWidth(page)).toBe(width);
	if (storyReview)
		await page.getByRole('region', { name: 'City parameters' }).screenshot({
			path: storyReviewDir + '/city-reference-' + width + '.png',
			style: '.site-header { visibility: hidden; }'
		});
	await start('Run growth example');
	await hero.getByRole('button', { name: 'Show study' }).click();
	await expect(canvas).not.toHaveAttribute('aria-label', /^City growth in /);
	await expect(hero.getByRole('button', { name: 'Grow city', exact: true })).toBeFocused();
	await storyShot(page, `city-study-${width}`);
});

journeys('docks modules on desktop in dark mode', async ({ page }) => {
	const viewport = { width: 1440, height: 900 };
	const colorScheme = 'dark';
	await page.setViewportSize(viewport);
	await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
	const canvas = await openStage(page, '/architecture/dock-study');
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
		expect(await viewportWidth(page)).toBe(viewport.width);
		await capture(study, name);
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

// The Supply hero is the motion system's showcase on the base city (#181, #182). Only a browser
// shows that the day plays on the stage's own frame loop, that pausing leaves no frame request
// behind, that scrubbing redraws the paused city and that the layers restyle one canvas.
journeys('plays, pauses and scrubs the /supply day on desktop', async ({ page }) => {
	const width = 1440;
	journeys.setTimeout(150_000);
	await page.setViewportSize({ width, height: 900 });
	await open(page, '/supply');
	const hero = page.getByRole('region', { name: 'A day of water and power' });
	const canvas = (await readyStages(page, 1)).first();
	const original = await canvas.elementHandle();
	await expect(canvas).toHaveAccessibleName(/^A city of (1\d|2\d|30) houses over one day/);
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
		await capture(hero, `supply-${width}-${theme.toLowerCase()}`);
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
	await capture(hero, `supply-${width}-solid`);
	await renderedChange(canvas, () => houses.getByRole('radio', { name: 'Glass' }).click());
	await renderedChange(canvas, () =>
		hero.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Plan' }).click()
	);
	await capture(hero, `supply-${width}-plan`);
	expect(await viewportWidth(page)).toBe(width);

	const fullscreen = hero.getByRole('button', { name: 'Enter fullscreen' });
	await fullscreen.click();
	await expect(hero.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
	await expect(scrubber).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(fullscreen).toBeFocused();

	await play.click();
	await expect(pause).toBeVisible();
	const resumed = Number(await canvas.getAttribute('data-stage-frames'));
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-stage-frames')))
		.toBeGreaterThan(resumed);
	await expect(page.locator('.chapter-hero canvas')).toHaveCount(1);
	expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
});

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
		const canvas = await openStage(page, '/supply');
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

journeys('tracks supply component reuse on mobile', async ({ page }) => {
	const width = 390;
	await page.setViewportSize({ width, height: 844 });
	const canvas = await openStage(page, '/supply/reuse');
	const original = await canvas.elementHandle();
	const hero = page.getByRole('region', { name: 'Component reuse chain' });
	await expect(hero.getByRole('combobox', { name: 'Reuse step' })).toHaveText('Deconstruction');
	await expect(canvas).toHaveAccessibleName(/Deconstruction$/);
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
	expect(await viewportWidth(page)).toBe(width);
	await capture(hero, 'reuse');
	await expect(
		page.getByRole('link', { name: 'Back to water and power in the city' })
	).toHaveAttribute('href', '/supply');
});

// City tabs and focus must change the displayed subject. This catches dead controls
// and stale renders in the page wiring. Module tests cover the focus policy. No hooks are added.
journeys('switches city steps and focuses on parcels', async ({ page }) => {
	const canvas = await openStage(page, '/city');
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

journeys('reads city storeys and lattice on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	await page.emulateMedia({ colorScheme: 'dark' });
	const canvas = await openStage(page, '/city');
	const hero = page.getByRole('region', { name: 'City plan, districts and lattice' });
	const steps = hero.getByRole('radiogroup', { name: 'City steps' });
	const peak = hero.getByRole('slider', { name: 'Peak storeys' });
	await expect(peak).toHaveAttribute('aria-valuenow', '120');
	await expect(hero.getByRole('slider', { name: 'Parcel limit' })).toHaveAttribute(
		'aria-valuenow',
		'24'
	);
	await expectStageRests(page, canvas);
	await expect(canvas).toHaveAttribute('data-stage-theme', 'dark');
	await capture(hero, `buildings-dark-${viewport.width}`);
	await renderedChange(canvas, () => steps.getByRole('radio', { name: 'Lattice' }).click());
	await capture(hero, `lattice-dark-${viewport.width}`);
	await renderedChange(canvas, () => choose(page, 'Focus', 'Height'));
	await expect(page.getByRole('figure', { name: 'Column height in storeys' })).toBeVisible();
	await renderedChange(canvas, () => peak.press('Home'));
	await expect(peak).toHaveAttribute('aria-valuenow', '1');
});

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

// Readouts must follow the pointer, while drawable builds wait for a commit.
// Taper must render during the gesture and reuse existing geometry.
// The visible value sits in the slider's label row beside its name.
function readout(slider: Locator) {
	return slider.locator(
		'xpath=ancestor::div[contains(@class, "control-slider-field")][1]//*[contains(@class, "control-slider-value")]'
	);
}

journeys('commits city geometry sliders and previews taper live', async ({ page }) => {
	const canvas = await openStage(
		page,
		'/city?step=04&seed=42&parcels=12&storeys=21&complexity=0&taper=-1'
	);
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

journeys(
	'changes the /surfaces plate level and transparency on one fullscreen stage',
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		const canvas = await openStage(page, '/surfaces');
		const original = await canvas.elementHandle();
		const hero = page.getByRole('region', { name: 'Material specimens' });
		await expect(canvas).toHaveAttribute('data-stage-theme', 'dark');
		const enter = hero.getByRole('button', { name: 'Enter fullscreen' });
		await expect(enter).toBeInViewport();
		await capture(hero, 'surfaces');
		await enter.click();
		const fullscreen = page.locator('.demo-shell:fullscreen');
		await expect(fullscreen.locator('canvas')).toHaveCount(1);
		const transparency = hero.getByRole('switch', { name: 'Transparency' });
		const builds = () => canvas.getAttribute('data-stage-drawable-builds');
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
		await page.keyboard.press('Escape');
		await expect(fullscreen).toHaveCount(0);
		await expect(enter).toBeFocused();
		expect(await viewportWidth(page)).toBe(390);
		expect(await canvas.evaluate((element, initial) => element === initial, original)).toBe(true);
	}
);

journeys('hydrates /surfaces capture URLs for both specimens', async ({ page }) => {
	let canvas = await openStage(page, '/surfaces?specimen=board&show=stripe&level=mid');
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

journeys('keeps the Court house preset when opening /architecture?sheet=town', async ({ page }) => {
	await open(page, '/architecture?sheet=town');
	await readyStages(page, 1);
	const shell = page.locator('.demo-shell');
	await expect(shell.getByRole('combobox', { name: 'Show' })).toHaveText('Town');
	await shell.getByRole('button', { name: 'Reset to preset' }).click();
	await expect(shell.getByRole('combobox', { name: 'Show' })).toContainText('One house');
});

// The material experiment must repaint the cut-out from a preset, from a surface clicked in the
// view and from the sidebar, and isolate one element. This catches a lost pick ray, stale
// drawables and a broken mode switch that the module tests cannot see. No hooks are added.
journeys('picks and repaints surfaces of the blocks cut-out on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	const canvas = await openStage(page, '/blocks');
	const shot = (name: string) =>
		canvas.screenshot({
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
	await expect(page.getByRole('combobox', { name: 'Preset', exact: true })).toHaveText('Custom');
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
});

journeys('updates the /paths schematic on mobile in dark mode', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	const colorScheme = 'dark';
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
	expect(await viewportWidth(page)).toBe(viewport.width);

	await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 1 (+7 m)'));
	await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 2 (+14 m)'));
	expect(await viewportWidth(page)).toBe(viewport.width);

	await renderedChange(canvas, () => choose(page, 'Route', 'Gate → Quay'));
	await renderedChange(canvas, () => choose(page, 'Inspect', 'Edge · upper-deck'));
	await expect(sidebar.getByRole('status')).toContainText(
		'Edge upper-deck (walkway) · upper-entry ↔ upper-exit'
	);
	await choose(page, 'Route', 'Gate → Court');
	await renderedChange(canvas, () => choose(page, 'Walkway level', 'Ground only'));
	await expect(sidebar.getByRole('status')).toHaveCount(0);
	await expect(page.getByRole('combobox', { name: 'Inspect', exact: true })).toHaveText('None');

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
	expect(await viewportWidth(page)).toBe(viewport.width);

	const enter = page.getByRole('button', { name: 'Enter fullscreen' });
	await enter.focus();
	await page.keyboard.press('Enter');
	const fullscreen = page.locator('.demo-shell:fullscreen');
	await expect(fullscreen.locator('canvas')).toHaveCount(1);
	await renderedChange(canvas, () => choose(page, 'Walkway level', 'Level 1 (+7 m)'));
	await fullscreen.getByRole('button', { name: 'Exit fullscreen' }).click();
	await expect(enter).toBeFocused();

	await capture(hero, `schematic-${viewport.width}-${colorScheme}`);
	await expect(page.getByRole('link', { name: "The chapter's city" })).toHaveAttribute(
		'href',
		'/paths'
	);
});

// Paths lays its network on the houses of the City chapter (#181). Only a browser shows that the
// layered picture draws in both themes and on a phone and that focus, walk and view restyle it.
journeys('layers /paths on the base city on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	journeys.setTimeout(150_000);
	await page.setViewportSize(viewport);
	const canvas = await openStage(page, '/paths');
	const hero = page.getByRole('region', { name: 'Lanes, stairs and rail in the city' });
	await expect(canvas).toHaveAccessibleName(
		/^Lanes, station stairs and an elevated rail line in a city of (1\d|2\d|30) houses$/
	);
	await expect(hero.getByRole('combobox', { name: 'Focus' })).toHaveText('Paths and rail');
	for (const theme of ['Light', 'Dark']) {
		await page.getByRole('radio', { name: theme, exact: true }).click();
		await expect(canvas).toHaveAttribute('data-stage-theme', theme.toLowerCase());
		expect(await distinctPixels(canvas)).toBe(true);
		await capture(hero, `paths-${viewport.width}-${theme.toLowerCase()}`);
	}
	await page.getByRole('radio', { name: 'Light', exact: true }).click();

	const show = hero.getByRole('radiogroup', { name: 'Show' });
	await renderedChange(canvas, () => show.getByRole('radio', { name: 'Station walk' }).click());
	await expect(canvas).toHaveAccessibleName(/^Walk from a house door to the station/);
	await capture(hero, `paths-${viewport.width}-walk`);
	await renderedChange(canvas, () => choose(page, 'Focus', 'All'));
	await renderedChange(canvas, () =>
		hero.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Plan' }).click()
	);
	await expect(canvas).toHaveAttribute('data-stage-view', 'plan');
	await capture(hero, `paths-${viewport.width}-plan`);
	expect(await viewportWidth(page)).toBe(viewport.width);
	await expect(page.getByRole('link', { name: 'City and valley' })).toHaveAttribute(
		'href',
		'/paths/valley'
	);
});

// Direct acceptance URLs on /paths/valley must activate after hydration instead of keeping the
// prerendered default town framing. Protects the preserved #63/#64 acceptance views.
journeys('applies /paths/valley acceptance query views after hydration', async ({ page }) => {
	await open(page, '/paths/valley');
	const defaultWidth = Number(
		await (await readyStages(page, 1)).first().getAttribute('data-stage-width')
	);

	const valleyStage = await openStage(page, '/paths/valley?extent=valley');
	await expect(
		page.getByRole('radiogroup', { name: 'Extent' }).getByRole('radio', { name: 'Valley' })
	).toBeChecked();
	expect(Number(await valleyStage.getAttribute('data-stage-width'))).toBeGreaterThan(defaultWidth);

	const routeStage = await openStage(page, '/paths/valley?route=on&frame=route');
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

	const dockStage = await openStage(page, '/paths/valley?frame=dock');
	const dockWidth = Number(await dockStage.getAttribute('data-stage-width'));
	expect(dockWidth).toBeLessThan(defaultWidth);

	const crossingStage = await openStage(page, '/paths/valley?frame=crossing');
	const crossingWidth = Number(await crossingStage.getAttribute('data-stage-width'));
	expect(crossingWidth).toBeLessThan(defaultWidth);
	expect(new Set([defaultWidth, routeWidth, dockWidth, crossingWidth]).size).toBeGreaterThan(2);
});
