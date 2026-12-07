import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
	capture,
	cameraState,
	canvasCenter,
	choose,
	distinctPixels,
	expectCameraReset,
	expectNoMeasurements,
	journeys,
	mouseDrag,
	open,
	openStage,
	readyStages,
	softwareRenderer,
	townSwiftShaderTimeoutMs,
	unobstructedCanvas,
	viewportWidth
} from './fixtures';

journeys.describe('390px touch camera (#168)', () => {
	journeys.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

	journeys('scrolls the page and orbits and pinches in sandbox Select', async ({ page }) => {
		const canvas = await openStage(page, '/sandbox');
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
		await capture(canvas, 'sandbox-touch-390');
	});
});

journeys(
	'pans with the sandbox Paint tool active and keeps R for Reseed (#168)',
	async ({ page }) => {
		const canvas = await openStage(page, '/sandbox');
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
	const canvas = await openStage(page, '/sandbox');
	const hero = page.getByRole('region', { name: 'Editable town' });
	const sidebar = hero.getByRole('complementary', { name: 'Editable town controls' });
	const stage = page.locator('[data-sandbox-placements]');
	await expect(hero.locator('.stage-view button')).toHaveCount(0);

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
	await capture(hero, 'sandbox-fullscreen-390');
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
	const canvas = await openStage(page, '/sandbox');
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
	const beforePaint = await canvas.screenshot(unobstructedCanvas);
	await stroke();
	await expect.poll(placements).toBeGreaterThan(0);
	await expect(page.getByRole('status')).toContainText(/\b[1-9]\d* houses? placed\b/);
	await expect(stage).toHaveAttribute('data-sandbox-waiting', '0');
	// Park the pointer off the canvas so the hover contour clears before comparing drawn houses.
	await page.mouse.move(0, 0);
	await expect
		.poll(async () => (await canvas.screenshot(unobstructedCanvas)).equals(beforePaint))
		.toBe(false);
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
	expect(original.world).toMatchObject({
		terrainRevision: '["valley",4,1201,{"sinuosity":1.15,"relief":0,"runoff":1}]',
		// 07d7b48e removes crossings whose decks cannot be certified against the terrain.
		topologyRevision: 'baa92bce668dc708',
		registryRevision: 'city-assets/4'
	});
	const saveText = JSON.stringify(original.strokes);
	expect(saveText).toContain('house/court-neutral');
	expect(saveText).toContain('park/grove');
	expect(JSON.parse(await readFile(resaved, 'utf8'))).toEqual(original);
});

journeys(
	'previews sandbox storey drags and Plan levels without editing the town',
	async ({ page }) => {
		const canvas = await openStage(page, '/sandbox');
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
	if (softwareRenderer) {
		journeys.setTimeout(120_000);
		page.setDefaultTimeout(townSwiftShaderTimeoutMs);
	}
	const canvas = await openStage(page, '/town?focus=plan');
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
	await capture(hero, 'town-sidebar');
	const frames = Number(await reloaded.getAttribute('data-stage-frames'));
	await page.setViewportSize({ width: 390, height: 844 });
	await expect
		.poll(async () => Number(await reloaded.getAttribute('data-stage-frames')))
		.toBeGreaterThan(frames);
	expect(await viewportWidth(page)).toBe(390);
	await capture(hero, 'town-sidebar-390');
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
		const valley = await openStage(page, '/paths/valley?route=on&frame=route');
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
		expect(await viewportWidth(page)).toBe(390);
		await valleyHero.screenshot({ path: info.outputPath('valley-mobile.png') });
	}
);

async function saveSandbox(page: Page, filename: string) {
	const downloadEvent = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	const path = journeys.info().outputPath(filename);
	await (await downloadEvent).saveAs(path);
	return path;
}
