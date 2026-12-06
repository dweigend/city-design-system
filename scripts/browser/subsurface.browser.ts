import { expect } from '@playwright/test';
import { capture, distinctPixels, journeys as test, openStage } from './fixtures';
import { rendererName } from './renderer';
import type { GraphDoc } from '../../src/lib/core/dataflow';

const route = '/architecture/modules/subsurface';
const renderer = rendererName();

for (const viewport of [
	{ width: 1366, height: 900 },
	{ width: 390, height: 844 }
]) {
	for (const theme of ['light', 'dark'] as const) {
		test(`renders the subsurface study and switches terrain at ${viewport.width}px in ${theme}`, async ({
			page
		}) => {
			await page.setViewportSize(viewport);
			await page.emulateMedia({ colorScheme: theme });
			await openStage(page, route);
			await expect(page.getByLabel(/^Terrace cutaway/)).toBeVisible();
			await expect.poll(() => distinctPixels(page.getByLabel(/^Terrace cutaway/))).toBe(true);
			await capture(page, `subsurface-terrace-${viewport.width}-${theme}-${renderer}`);
			const choice = page.getByRole('combobox', { name: 'Terrain profile' });
			if (!(await choice.isVisible()))
				await page.getByRole('button', { name: 'Show settings' }).click();
			await choice.click();
			await page.getByRole('option', { name: 'Slope', exact: true }).click();
			await expect(page).toHaveURL(/terrain=slope/);
			await expect(page.getByLabel(/^Slope cutaway/)).toBeVisible();
			await capture(page, `subsurface-slope-${viewport.width}-${theme}-${renderer}`);
		});
	}
}

test('the module sandbox palette exposes all ten new operations and adds a terrain node', async ({
	page
}) => {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await openStage(
		page,
		'/architecture/modules',
		page.getByRole('region', { name: 'Module study' })
	);
	await page.getByRole('button', { name: 'Show graph' }).click();
	const graph = page.getByRole('region', { name: 'Architecture pipeline' }).last();
	await graph.getByRole('combobox', { name: 'Operation' }).click();
	for (const name of [
		'Subsurface site',
		'Volume passports',
		'Root down',
		'Divide tissue',
		'Sprout spiral',
		'Reach for light',
		'Forage network',
		'Digest and fruit',
		'Branching vegetation',
		'Surface colonization'
	])
		await expect(page.getByRole('option', { name, exact: true })).toHaveCount(1);
	await page.getByRole('option', { name: 'Subsurface site', exact: true }).click();
	await graph.getByRole('button', { name: 'Add node' }).click();
	const node = graph.getByRole('group', { name: /Subsurface site, subsurface-site/ });
	await expect(node).toBeVisible();
	await graph.getByRole('button', { name: 'Copy graph JSON' }).click();
	const doc = await page.evaluate(
		async () => JSON.parse(await navigator.clipboard.readText()) as GraphDoc
	);
	const authored: GraphDoc = {
		...doc,
		outputs: { ...doc.outputs, foundations: { node: 'subsurface-site', port: 'parts' } },
		edges: [
			...doc.edges,
			{
				id: 'published-structure-to-subsurface',
				from: { node: 'occupied-site', port: 'structureSite' },
				to: { node: 'subsurface-site', port: 'structure' }
			},
			{
				id: 'published-foundations-to-subsurface',
				from: { node: 'bear', port: 'foundations' },
				to: { node: 'subsurface-site', port: 'foundations' }
			}
		]
	};
	await page.evaluate((json) => navigator.clipboard.writeText(json), JSON.stringify(authored));
	await graph.getByRole('button', { name: 'Paste graph JSON' }).click();
	await expect(node.getByText('Feeds no result')).toHaveCount(0);
	await node.click();
	const terrain = graph.getByRole('combobox', { name: 'Terrain' });
	await terrain.click();
	await page.getByRole('option', { name: 'terrace', exact: false }).click();
	await expect(terrain).toContainText(/terrace/i);
	await capture(graph, `subsurface-graph-desktop-${renderer}`);
});
