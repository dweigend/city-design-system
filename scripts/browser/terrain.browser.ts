import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { journeys } from './fixtures';

type Texel = readonly [number, number, number, number];

declare global {
	interface Window {
		terrainFixture: {
			render(base: Texel, epoch: Texel, blend: number, shade: boolean): Promise<number[]>;
			errors: string[];
		};
	}
}

const url = 'http://localhost/terrain-blend';
const entry = fileURLToPath(
	new URL('../../src/lib/scene/stage/terrain.evidence.ts', import.meta.url)
);

journeys(
	'blends terrain height, both gradients and bank distance in their original channels',
	async ({ page }) => {
		const fixture = execFileSync('bun', ['build', entry, '--target=browser'], {
			encoding: 'utf8',
			maxBuffer: 8 * 1024 * 1024
		});
		await page.route(url, (route) =>
			route.fulfill({ contentType: 'text/html', body: '<!doctype html><canvas></canvas>' })
		);
		await page.goto(url);
		await page.addScriptTag({ type: 'module', content: fixture });
		await page.waitForFunction(() => window.terrainFixture);

		const values = await page.evaluate(async () => {
			const { render } = window.terrainFixture;
			const base = [16, -0.5, 0.25, 8] as const;
			const epoch = [32, 2.5, -1.75, 88] as const;
			return [
				await render(base, epoch, 0, false),
				await render(base, epoch, 0.25, false),
				await render(base, epoch, 1, false)
			];
		});
		for (const [i, expected] of [
			[16, -0.5, 0.25, 8],
			[20, 0.25, -0.25, 28],
			[32, 2.5, -1.75, 88]
		].entries()) {
			expected.forEach((value, channel) => expect(values[i][channel]).toBeCloseTo(value, 3));
		}

		const [flat, bank, east, north] = await page.evaluate(async () => {
			const { render } = window.terrainFixture;
			const level = [17, 0, 0, 100] as const;
			return [
				(await render(level, level, 0.5, true))[0],
				(await render([17, 0, 0, 80], [17, 0, 0, -72], 0.5, true))[0],
				(await render(level, [17, 4, 0, 100], 0.5, true))[0],
				(await render(level, [17, 0, 4, 100], 0.5, true))[0]
			];
		});
		// Soft studio light: the bank shades the shore, a slope turned to the light stays as pale as
		// level paper, and only the slope turned away takes a gentle shade.
		expect(flat - bank).toBeGreaterThan(0.1);
		expect(Math.abs(flat - east)).toBeLessThan(0.03);
		expect(east - north).toBeGreaterThan(0.1);
		expect(await page.evaluate(() => window.terrainFixture.errors)).toEqual([]);
	}
);
