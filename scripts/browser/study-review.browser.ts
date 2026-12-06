import { expect, type Page } from '@playwright/test';
import { expectStageRests, journeys, openStage, renderedChange } from './fixtures';
import { rendererName } from './renderer';

const route = '/architecture/modules';
const renderer = rendererName();

async function selectNode(page: Page, name: string) {
	const graph = page.getByRole('region', { name: 'Architecture pipeline' }).last();
	await graph.getByRole('button', { name: 'Fit graph' }).click();
	await graph.getByRole('group', { name, exact: true }).click();
	return graph;
}

journeys(
	'blocked span changes the reach range in the graph and sidebar',
	async ({ page }, testInfo) => {
		const study = page.getByRole('region', { name: 'Span study · 42' });
		const stage = await openStage(page, `${route}?span=study&seed=42`, study);
		const sidebar = study.getByRole('slider', { name: 'Maximum reach (m)', exact: true });
		await page.getByRole('button', { name: 'Show graph' }).click();
		const graph = await selectNode(page, 'Span study, span-ensemble');
		const reach = graph.getByRole('slider', { name: 'Reach (m)', exact: true });
		const minimum = await reach.getAttribute('aria-valuemin');
		const compareBounds = async () => {
			for (const attr of ['aria-valuemin', 'aria-valuemax'])
				await expect(sidebar).toHaveAttribute(attr, (await reach.getAttribute(attr)) ?? '');
		};
		await compareBounds();
		await renderedChange(stage, () =>
			graph.getByRole('switch', { name: 'Blocked', exact: true }).click()
		);
		await expect(reach).not.toHaveAttribute('aria-valuemin', minimum ?? '');
		await compareBounds();
		await expect(graph.getByLabel('Graph diagnostics')).toHaveCount(0);
		await study.screenshot({ path: testInfo.outputPath(`span-blocked-desktop-${renderer}.png`) });
	}
);

journeys(
	'the frame seed field keeps the chosen rule and graph edits',
	async ({ page }, testInfo) => {
		const stage = await openStage(
			page,
			`${route}?frames=individual&seed=3`,
			page.getByRole('region', { name: 'Local frames · 3' })
		);
		const rule = page.getByRole('combobox', { name: 'Frame rule', exact: true });
		await rule.click();
		await renderedChange(stage, () =>
			page.getByRole('option', { name: 'Zero', exact: true }).click()
		);
		await expect(rule).toHaveText('Zero');
		await page.getByRole('button', { name: 'Show graph' }).click();
		const graph = await selectNode(page, 'Connections, connect');
		const suggestions = graph.getByRole('switch', { name: 'Suggestions', exact: true });
		await expect(suggestions).toBeChecked();
		await suggestions.click();
		await expect(suggestions).not.toBeChecked();
		const seed = page.getByRole('textbox', { name: 'Seed', exact: true });
		await renderedChange(stage, () => seed.fill('4'));
		await expect(page.getByRole('region', { name: 'Local frames · 4' })).toBeVisible();
		await expect(rule).toHaveText('Zero');
		await expect(suggestions).not.toBeChecked();
		await expect(graph.getByLabel('Graph diagnostics')).toHaveCount(0);
		await stage.screenshot({ path: testInfo.outputPath(`frame-reseeded-desktop-${renderer}.png`) });
	}
);

journeys('shell and pierce summaries follow their edited recipes', async ({ page }) => {
	const shell = page.getByRole('region', { name: 'Shell study · 42' });
	await openStage(page, `${route}?shell=study&seed=42&facets=4`, shell);
	await page.getByRole('button', { name: 'Show graph' }).click();
	const shellGraph = await selectNode(page, 'Shell study, shell-ensemble');
	const facets = shellGraph.getByRole('slider', { name: 'Facets', exact: true });
	await facets.press('ArrowRight');
	await expect(shell.getByRole('status').filter({ hasText: '5 facets' })).toBeVisible();

	const pierce = page.getByRole('region', { name: 'Pierce study · 42' });
	await openStage(page, `${route}?pierce=study&seed=42&core=flat`, pierce);
	await page.getByRole('button', { name: 'Show graph' }).click();
	const pierceGraph = await selectNode(page, 'Pierce study, pierce-ensemble');
	await pierceGraph.getByRole('combobox', { name: 'Core', exact: true }).click();
	await page.getByRole('option', { name: 'Group', exact: true }).click();
	await expect(pierce.getByRole('status').filter({ hasText: 'group core' })).toBeVisible();
});

journeys('moving a graph node leaves the stage frame unchanged', async ({ page }) => {
	const stage = await openStage(page, route, page.getByRole('region', { name: 'Module study' }));
	await page.getByRole('button', { name: 'Show graph' }).click();
	const graph = await selectNode(page, 'Growth, grow-along-axis');
	const node = graph.getByRole('group', { name: 'Growth, grow-along-axis', exact: true });
	await expectStageRests(page, stage);
	const before = await node.boundingBox();
	if (!before) throw new Error('Expected the graph node to be visible');
	const frames = await stage.getAttribute('data-stage-frames');
	const x = before.x + before.width / 2;
	const y = before.y + 8;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 25, y + 30, { steps: 4 });
	await page.mouse.up();
	await expect.poll(async () => (await node.boundingBox())?.x).toBeGreaterThan(before.x);
	await expectStageRests(page, stage);
	await expect(stage).toHaveAttribute('data-stage-frames', frames ?? '');
});

journeys(
	'pierce keeps a valid off draft when the unedited base fails on a new seed',
	async ({ page }) => {
		const initial = page.getByRole('region', { name: 'Pierce study · 19' });
		await openStage(page, `${route}?pierce=study&core=tower&facets=12&seed=19`, initial);
		await page.getByRole('button', { name: 'Show graph' }).click();
		await expect(page.getByRole('region', { name: 'Architecture pipeline' })).toBeVisible();
		const selection = initial.getByRole('combobox', { name: 'Pierce selection', exact: true });
		await selection.click();
		await page.getByRole('option', { name: 'off', exact: true }).click();
		await expect(initial.getByRole('status').filter({ hasText: '0 of' })).toBeVisible();
		// Trigger SvelteKit client navigation to seed 1 while preserving the mounted study draft.
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = `${window.location.pathname}?pierce=study&core=tower&facets=12&seed=1`;
			document.body.append(link);
			link.click();
			link.remove();
		});
		const next = page.getByRole('region', { name: 'Pierce study · 1' });
		await expect(next).toBeVisible();
		await expect(next.locator('canvas')).toBeVisible();
		await expect(next.getByRole('status').filter({ hasText: '0 of' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Architecture pipeline' })).toBeVisible();
	}
);

journeys(
	'pierce drops an unrelated off draft when navigating to a failing recipe URL',
	async ({ page }) => {
		const initial = page.getByRole('region', { name: 'Pierce study · 42' });
		await openStage(page, `${route}?pierce=study&core=flat&facets=4&seed=42`, initial);
		const selection = initial.getByRole('combobox', { name: 'Pierce selection', exact: true });
		await selection.click();
		await page.getByRole('option', { name: 'off', exact: true }).click();
		await expect(
			initial.getByRole('status').filter({ hasText: 'flat core · 4 facets' })
		).toBeVisible();
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = `${window.location.pathname}?pierce=study&core=tower&facets=12&seed=1`;
			document.body.append(link);
			link.click();
			link.remove();
		});
		const next = page.getByRole('region', { name: 'Pierce study · 1' });
		await expect(next).toBeVisible();
		await expect(next.getByRole('status')).not.toContainText('flat core');
		await expect(next.getByRole('status')).toContainText('Rule could not fit a pierce');
	}
);
