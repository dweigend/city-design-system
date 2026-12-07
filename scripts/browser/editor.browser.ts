import { expect, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { required } from '../../src/lib/core/invariant';
import {
	capture,
	choose,
	distinctPixels,
	expectNoMeasurements,
	journeys,
	open,
	openStage,
	openLandscape,
	renderedChange,
	viewportWidth
} from './fixtures';

journeys('lays out the landscape hero and inspector on mobile', async ({ page }) => {
	const viewport = { width: 390, height: 844 };
	await page.setViewportSize(viewport);
	const canvas = await openLandscape(page);
	const hero = page.getByRole('region', { name: 'River valley' });
	await expect(hero).toHaveCSS('touch-action', 'auto');
	await expect(canvas).toHaveCSS('touch-action', 'auto');
	await expect(canvas).toBeInViewport({ ratio: 1 });
	const sidebar = hero.getByRole('complementary', { name: 'River valley controls' });
	await expect(sidebar.getByRole('button', { name: 'Enter fullscreen' })).toBeInViewport({
		ratio: 1
	});
	// On a phone the one sidebar docks as a sheet under the view; nothing floats over the canvas.
	await expect(sidebar).toHaveCSS('position', 'static');
	const canvasBox = await canvas.boundingBox();
	const sheetBox = await sidebar.boundingBox();
	if (!canvasBox || !sheetBox) throw new Error('Expected canvas and sheet boxes');
	expect(sheetBox.y).toBeGreaterThanOrEqual(canvasBox.y + canvasBox.height - 1);
	for (const name of ['Plan', 'Iso'])
		await expect(sidebar.getByRole('radio', { name })).toBeVisible();
	for (const name of ['Reset view', 'New terrain'])
		await expect(sidebar.getByRole('button', { name })).toBeVisible();
	await expect(sidebar.getByRole('combobox', { name: 'Preset' })).toBeVisible();
	await expect(hero.locator('.stage-view button')).toHaveCount(0);
	const inspector = sidebar;
	for (const name of ['Meander', 'Relief', 'Runoff']) {
		await expect(inspector.getByRole('slider', { name: `${name} (ratio)` })).toBeVisible();
	}
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	expect(await viewportWidth(page)).toBe(viewport.width);
	await page.getByRole('radio', { name: 'Dark' }).click();
	await expect(canvas).toHaveAttribute('data-stage-theme', 'dark');
	await capture(hero, `landscape-${viewport.width}`);

	await hero.getByRole('button', { name: 'Code', exact: true }).click();
	const source = hero.getByRole('region', { name: 'Preset source' });
	await expect(source.locator('.cm-content')).toBeAttached();
	await expect(source.getByRole('navigation', { name: 'Code sections' })).toBeInViewport();
	const stageBox = await canvas.boundingBox();
	const sourceBox = await source.boundingBox();
	if (!stageBox || !sourceBox) throw new Error('The stage and editor need layout boxes');
	expect(sourceBox.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
	expect(await viewportWidth(page)).toBe(viewport.width);
	await capture(hero, `landscape-code-${viewport.width}`);
});

journeys(
	'switches landscape presets and updates the scene from live TypeScript',
	async ({ page }) => {
		const requested: string[] = [];
		const workers: string[] = [];
		page.on('request', (request) => requested.push(request.url()));
		page.on('worker', (worker) => workers.push(worker.url()));
		const canvas = await openLandscape(page);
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

		// Opening and closing the Code section stands in for the former panel tabs.
		const codeTab = hero.getByRole('button', { name: 'Code', exact: true });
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
		const editRunoff = (value: number) =>
			original.replace(
				'...valleyParams,',
				`...valleyParams,\n\trunoff: { ...valleyParams.runoff, default: ${value} },`
			);
		await renderedChange(canvas, () => content.fill(editRunoff(1.5)));
		await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
		await expect(hero.locator('canvas')).toHaveCount(1);
		// The stage keeps its place and the sidebar holds the editor beside it.
		const stageBox = await canvas.boundingBox();
		const sourceBox = await source.boundingBox();
		expect(sourceBox && stageBox && sourceBox.x).toBeGreaterThan(
			(stageBox?.x ?? 0) + (stageBox?.width ?? 0) - 1
		);
		await capture(hero, 'landscape-code-desktop');
		await codeTab.click();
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
		// Commit the pending edit even when the editor closes before it renders.
		await content.fill(editRunoff(1.3));
		await codeTab.click();
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1.3'
		);
		await codeTab.click();
		await source.getByRole('button', { name: 'Inputs', exact: true }).click();
		await expect(content).toContainText('default: 1.3');
		await content.fill('export default (');
		await expect(source.getByLabel('Code diagnostics')).toBeVisible();
		await content.fill(original.replace('const { seed', 'while (true) {}\n\tconst { seed'));
		await expect(source.getByLabel('Code diagnostics')).toHaveText('Preset execution timed out.');
		await codeTab.click();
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
		await expect(hero.getByRole('slider', { name: 'Runoff (ratio)' })).toHaveAttribute(
			'aria-valuenow',
			'1'
		);
		await codeTab.click();
		await source.getByRole('button', { name: 'Visualization', exact: true }).click();
		await expect(content).toContainText('const valley = catchment.create(runoff);');
		await expect(source.getByLabel('Code diagnostics')).toHaveCount(0);
		await codeTab.click();
		await expect(source).toHaveCount(0);
	}
);

journeys('edits the executable City presets and restores the shipped source', async ({ page }) => {
	const workers: string[] = [];
	page.on('worker', (worker) => workers.push(worker.url()));
	const canvas = await openStage(page, '/city?preset=plan');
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
	await capture(hero, 'city-code-desktop');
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
	await capture(hero, 'city-code-mobile');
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

journeys('sends City taper changes to an edited preset', async ({ page }) => {
	const canvas = await openStage(page, '/city?preset=districts');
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

for (const [route, preset, filename, edit] of [
	['surfaces', 'Stripe laminate', '3-stripes', "default: 'cork'"],
	['architecture', 'Setback', '2-setback', "default: 'baseline'"]
] as const) {
	journeys(`edits the /${route} preset in the shared code panel`, async ({ page }) => {
		const canvas = await openStage(page, `/${route}`);
		const shell = page.locator('.demo-shell');
		await expect(shell.locator('.cm-editor')).toHaveCount(0);
		await choose(page, 'Preset', preset);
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
		await capture(shell, `${route}-code`);
		await shell.getByRole('button', { name: 'Code', exact: true }).click();
		await renderedChange(canvas, () =>
			shell.getByRole('button', { name: 'Reset to preset' }).click()
		);
		await expect(shell.getByRole('combobox', { name: 'Preset' })).toBeFocused();
		await expect(shell.locator('canvas')).toHaveCount(1);
	});
}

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
	await capture(sidebar, 'inspector-specimen-390');
});

// The graph panel is a node editor: a node added from the palette can be wired, edited and
// deleted, and its parameter reaches the picture (#297, #298, #299).
journeys('adds, wires, edits and deletes a node in the architecture graph', async ({ page }) => {
	const study = page.getByRole('region', { name: 'Module study' });
	const stage = await openStage(page, '/architecture/modules', study);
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
