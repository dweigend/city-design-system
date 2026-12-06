import { expect, type Locator, type Page } from '@playwright/test';
import { cameraState, distinctPixels, journeys, openStage, renderedChange } from './fixtures';
import { rendererName } from './renderer';

const route = '/architecture/modules';
const renderer = rendererName();

async function selectNode(page: Page, name: string) {
	const graph = page.getByRole('region', { name: 'Architecture pipeline' }).last();
	await graph.getByRole('button', { name: 'Fit graph' }).click();
	await graph.getByRole('group', { name, exact: true }).click();
	return graph;
}

async function adjust(slider: Locator, key: 'Home' | 'End' | 'ArrowLeft' | 'ArrowRight') {
	await slider.press(key);
	await expect(slider).toBeFocused();
}

journeys(
	'Storeys and graph growth update the built tower across zero',
	async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1366, height: 900 });
		await page.emulateMedia({ colorScheme: 'light' });
		const study = page.getByRole('region', { name: 'Module study' });
		const stage = await openStage(page, route, study);
		const storeys = study.getByRole('slider', { name: 'Storeys', exact: true });
		const grow = study.getByRole('switch', { name: 'Grow tower' });
		await expect(grow).not.toBeChecked();
		const elevation = async () => Number((await cameraState(stage)).direction?.split(',')[2]);
		const initialElevation = await elevation();
		await renderedChange(stage, () => adjust(storeys, 'End'));
		expect(await elevation()).toBeGreaterThan(initialElevation);
		await expect(storeys).toHaveAttribute(
			'aria-valuenow',
			(await storeys.getAttribute('aria-valuemax')) ?? ''
		);
		await study.screenshot({
			path: testInfo.outputPath(`storeys-cap-desktop-light-${renderer}.png`)
		});
		await renderedChange(stage, () => adjust(storeys, 'Home'));
		await renderedChange(stage, () => adjust(storeys, 'ArrowRight'));
		await renderedChange(stage, () => grow.click());
		const short = await cameraState(stage);
		await renderedChange(stage, () => adjust(storeys, 'ArrowRight'));
		expect((await cameraState(stage)).width).toBeGreaterThanOrEqual(short.width);
		await renderedChange(stage, () => adjust(storeys, 'ArrowLeft'));

		const fill = study.getByRole('slider', { name: 'Fill X', exact: true });
		await renderedChange(stage, () => adjust(fill, 'ArrowLeft'));

		const graphToggle = page.getByRole('button', { name: 'Show graph' });
		await graphToggle.click();
		const graph = await selectNode(page, 'Growth, grow-along-axis');
		const steps = graph.getByRole('slider', { name: 'Growth steps', exact: true });
		const authored = graph.getByRole('group', { name: /^Body.*body-placement$/ });
		await expect(authored).toHaveCount(1);
		await renderedChange(stage, () => adjust(steps, 'Home'));
		await expect(steps).toHaveAttribute('aria-valuenow', '0');
		await expect(authored).toHaveCount(0);
		await renderedChange(stage, () => adjust(steps, 'ArrowRight'));
		await expect(steps).toHaveAttribute('aria-valuenow', '1');
		await expect(graph.getByLabel('Graph diagnostics')).toHaveCount(0);
		await expect.poll(() => distinctPixels(stage)).toBe(true);
		await page.screenshot({ path: testInfo.outputPath(`growth-desktop-light-${renderer}.png`) });
		await page.getByRole('button', { name: 'Hide graph', exact: true }).click();
		const seed = study.getByRole('textbox', { name: 'Seed', exact: true });
		await seed.fill('1');
		await renderedChange(stage, () => seed.press('Enter'));
	}
);

journeys(
	'the span graph edits the rendered study at narrow viewport',
	async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: 'dark' });
		const stage = await openStage(
			page,
			`${route}?span=study&seed=42&reach=2.3`,
			page.getByRole('region', { name: 'Span study · 42' })
		);
		await expect.poll(() => distinctPixels(stage)).toBe(true);
		await page.screenshot({ path: testInfo.outputPath(`span-narrow-dark-${renderer}.png`) });
		await page.getByRole('button', { name: 'Show graph' }).click();
		const graph = await selectNode(page, 'Span study, span-ensemble');
		const mode = graph.getByRole('combobox', { name: 'Mode', exact: true });
		await mode.click();
		await renderedChange(stage, () =>
			page.getByRole('option', { name: 'Off', exact: true }).click()
		);
		await expect(graph.getByRole('group', { name: 'Span ports, select-span-ports' })).toHaveCount(
			0
		);
		await mode.click();
		await renderedChange(stage, () =>
			page.getByRole('option', { name: 'Deck', exact: true }).click()
		);
		await expect(graph.getByLabel('Graph diagnostics')).toHaveCount(0);
		await page.screenshot({ path: testInfo.outputPath(`span-graph-narrow-dark-${renderer}.png`) });
	}
);

journeys('frame, span and pierce views show fitted geometry', async ({ page }, testInfo) => {
	for (const [label, query, region] of [
		['frame', 'frames=individual&seed=3', 'Local frames · 3'],
		['span', 'span=study&seed=42&reach=2.3', 'Span study · 42'],
		['flat-pierce', 'pierce=study&seed=42&core=flat', 'Pierce study · 42'],
		['group-pierce', 'pierce=study&seed=42&core=group', 'Pierce study · 42']
	]) {
		for (const [width, height, theme] of [
			[1366, 900, 'dark'],
			[1366, 900, 'light'],
			[390, 844, 'dark'],
			[390, 844, 'light']
		] as const) {
			await page.setViewportSize({ width, height });
			await page.emulateMedia({ colorScheme: theme });
			const canvas = await openStage(
				page,
				`${route}?${query}`,
				page.getByRole('region', { name: region })
			);
			await expect.poll(() => distinctPixels(canvas)).toBe(true);
			await canvas.screenshot({
				path: testInfo.outputPath(`${label}-${width}-${theme}-${renderer}.png`)
			});
		}
	}
});

journeys('the tall address outline fits a phone in both themes', async ({ page }, testInfo) => {
	for (const theme of ['light', 'dark'] as const) {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: theme });
		const study = page.getByRole('region', { name: 'Module study' });
		const stage = await openStage(page, route, study);
		const settings = study.getByRole('button', { name: 'Settings', exact: true });
		await settings.click();
		const storeys = study.getByRole('slider', { name: 'Storeys', exact: true });
		await adjust(storeys, 'End');
		await expect(storeys).toHaveAttribute(
			'aria-valuenow',
			(await storeys.getAttribute('aria-valuemax')) ?? ''
		);
		await settings.click();
		await expect.poll(() => distinctPixels(stage)).toBe(true);
		await page.screenshot({
			path: testInfo.outputPath(`storeys-cap-narrow-${theme}-${renderer}.png`)
		});
	}
});

type ProbeWindow = {
	studyWorkerProbe: { hold(): void; release(): void; targets: number[]; picks: number[] };
};

async function observeStudyWorker(page: Page) {
	await page.addInitScript(() => {
		const replies: (() => void)[] = [];
		const targets: number[] = [];
		const picks: number[] = [];
		let held = false;
		Object.assign(window, {
			studyWorkerProbe: {
				targets,
				picks,
				hold() {
					held = true;
				},
				release() {
					held = false;
					for (const reply of replies.splice(0)) reply();
				}
			}
		});
		const descriptor = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
		Object.defineProperty(Worker.prototype, 'onmessage', {
			...descriptor,
			set(handler: (event: MessageEvent) => void) {
				descriptor?.set?.call(this, (event: MessageEvent) => {
					if (held) replies.push(() => handler(event));
					else handler(event);
				});
			}
		});
		const post = Worker.prototype.postMessage;
		Worker.prototype.postMessage = function (data, ...rest) {
			const action = data.session?.actions?.at(-1)?.action;
			if (action?.kind === 'limit') targets.push(action.edit.targetValue);
			if (action?.kind === 'pick') picks.push(action.displayedRevision);
			return Reflect.apply(post, this, [data, ...rest]);
		};
	});
}

journeys('Fill X can return to its original value before the worker replies', async ({ page }) => {
	await observeStudyWorker(page);
	const study = page.getByRole('region', { name: 'Module study' });
	const stage = await openStage(page, route, study);
	const slider = study.getByRole('slider', { name: 'Fill X', exact: true });
	await slider.scrollIntoViewIfNeeded();
	await expect(slider).toHaveAttribute('aria-valuenow', '1');
	const track = await slider.locator('xpath=..').boundingBox();
	const thumb = await slider.boundingBox();
	if (!track || !thumb) throw new Error('Expected the Fill X slider');
	const min = Number(await slider.getAttribute('aria-valuemin'));
	const max = Number(await slider.getAttribute('aria-valuemax'));
	const y = thumb.y + thumb.height / 2;
	const start = thumb.x + thumb.width / 2;
	const reduced = track.x + (track.width * (0.85 - min)) / (max - min);
	const drag = async (from: number, to: number) => {
		await page.mouse.move(from, y);
		await page.mouse.down();
		await page.mouse.move(to, y, { steps: 3 });
		await page.mouse.up();
	};

	// Keep worker messages pending while both real pointer releases reach the control.
	await page.evaluate(() => (window as unknown as ProbeWindow).studyWorkerProbe.hold());
	await drag(start, reduced);
	await expect(slider).toHaveAttribute('aria-valuenow', '0.85');
	await drag(reduced, start);
	const targets = await page.evaluate(
		() => (window as unknown as ProbeWindow).studyWorkerProbe.targets
	);
	expect(targets).toEqual([0.85, 1]);
	const frame = Number(await stage.getAttribute('data-stage-frames'));
	await page.evaluate(() => (window as unknown as ProbeWindow).studyWorkerProbe.release());
	await expect
		.poll(async () => Number(await stage.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frame);
	await expect(slider).toHaveAttribute('aria-valuenow', '1');
});

journeys(
	'stage picks wait until the worker replaces a local preview',
	async ({ page }, testInfo) => {
		await observeStudyWorker(page);
		const study = page.getByRole('region', { name: 'Module study' });
		const stage = await openStage(page, route, study);
		const slider = study.getByRole('slider', { name: 'Fill X', exact: true });
		await slider.scrollIntoViewIfNeeded();
		await expect(slider).toHaveAttribute('aria-valuenow', '1');

		await page.evaluate(() => (window as unknown as ProbeWindow).studyWorkerProbe.hold());
		await renderedChange(stage, () => adjust(slider, 'ArrowLeft'));
		await stage.click();
		const picks = () =>
			page.evaluate(() => (window as unknown as ProbeWindow).studyWorkerProbe.picks);
		expect(await picks()).toEqual([]);
		await stage.screenshot({ path: testInfo.outputPath(`preview-picks-blocked-${renderer}.png`) });

		const frame = Number(await stage.getAttribute('data-stage-frames'));
		await page.evaluate(() => (window as unknown as ProbeWindow).studyWorkerProbe.release());
		await expect
			.poll(async () => Number(await stage.getAttribute('data-stage-frames')))
			.toBeGreaterThan(frame);
		await stage.click();
		await expect.poll(async () => (await picks()).length).toBe(1);
		await stage.screenshot({ path: testInfo.outputPath(`preview-picks-restored-${renderer}.png`) });
	}
);
