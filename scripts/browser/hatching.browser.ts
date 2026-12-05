import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { journeys } from './fixtures';

declare global {
	interface Window {
		hatchFixture: {
			sampleShader(samples: (readonly [number, number, number, number])[]): Promise<number[]>;
			renderSpecimens(
				path: 'Single' | 'Batch',
				bearing: number,
				hatch: number
			): Promise<{ center: number[]; individualCount: number }>;
			errors: string[];
			adapter: string;
		};
	}
}

const fixtureUrl = 'http://localhost/hatch-specimens';
const entry = fileURLToPath(
	new URL('../../src/lib/scene/stage/hatching.evidence.ts', import.meta.url)
);

journeys(
	'pencil hatch uses a face tangent and blends pitches on both fill paths',
	async ({ page }, testInfo) => {
		const fixture = execFileSync('bun', ['build', entry, '--target=browser'], {
			encoding: 'utf8',
			maxBuffer: 8 * 1024 * 1024
		});
		await page.route(fixtureUrl, (route) =>
			route.fulfill({ contentType: 'text/html', body: '<!doctype html><canvas></canvas>' })
		);
		await page.goto(fixtureUrl);
		await page.addScriptTag({ type: 'module', content: fixture });
		await page.waitForFunction(() => window.hatchFixture);
		const adapter = await page.evaluate(() => window.hatchFixture.adapter);
		console.log(`Pencil hatch WebGPU: ${adapter}`);

		const normals = [
			[1, 0, 0],
			[0, 1, 0],
			[0, 0, 1],
			[1, 1, 1],
			[-1, -1, -1],
			[-1, 1, 1],
			[-2, 5, 7],
			[7, -5, -2],
			[1, 0, 1],
			[0, 0, 0]
		] as const;
		const octaves = [-1, -0.999, -0.75, -0.5, -0.25, -0.001, 0, 0.001];
		const samples = await page.evaluate(
			({ normals, octaves }) =>
				window.hatchFixture.sampleShader([
					...normals.map(([x, y, z]) => [x, y, z, 0] as const),
					...octaves.map((octave) => [1, 0, 0, octave] as const)
				]),
			{ normals, octaves }
		);
		// The three shader outputs are distances along the hatch coordinate for unit axis steps.
		for (const [i, [nx, ny, nz]] of normals.entries()) {
			const [dx, dy, dz] = samples.slice(i * 4, i * 4 + 3);
			const normalLength = Math.hypot(nx, ny, nz);
			expect(Math.hypot(dx, dy, dz), `unit gradient on normal ${[nx, ny, nz]}`).toBeCloseTo(1, 5);
			expect(normalLength ? (dx * nx + dy * ny + dz * nz) / normalLength : dz).toBeCloseTo(0, 5);
		}
		// The first two outputs retain equal horizontal and vertical shares on the vertical walls.
		expect(Math.abs(samples[1])).toBeCloseTo(Math.SQRT1_2, 5);
		expect(Math.abs(samples[2])).toBeCloseTo(Math.SQRT1_2, 5);
		expect(Math.abs(samples[4])).toBeCloseTo(Math.SQRT1_2, 5);
		expect(Math.abs(samples[6])).toBeCloseTo(Math.SQRT1_2, 5);

		const blends = octaves.map((_, i) => samples[(normals.length + i) * 4 + 3]);
		const [low, afterLow, quarter, middle, threeQuarters, beforeHigh, next, afterNext] = blends;
		expect(low).toBe(0);
		expect(next).toBe(0);
		expect(middle).toBeCloseTo(0.5, 5);
		expect(afterLow).toBeGreaterThan(low);
		expect(afterLow).toBeLessThan(0.00001);
		expect(quarter).toBeGreaterThan(afterLow);
		expect(quarter).toBeLessThan(middle);
		expect(threeQuarters).toBeGreaterThan(middle);
		expect(threeQuarters).toBeLessThan(beforeHigh);
		expect(beforeHigh).toBeCloseTo(1, 5);
		expect(afterNext).toBeCloseTo(afterLow, 6);

		for (const path of ['Single', 'Batch'] as const) {
			for (const bearing of [0.55, 1.15]) {
				const { on, off, individualCount } = await page.evaluate(
					async ({ path, bearing }) => {
						const off = (await window.hatchFixture.renderSpecimens(path, bearing, 0)).center;
						const { center: on, individualCount } = await window.hatchFixture.renderSpecimens(
							path,
							bearing,
							1
						);
						return { on, off, individualCount };
					},
					{ path, bearing }
				);
				expect(individualCount).toBe(path === 'Single' ? 2 : 0);
				// The interior of the shaded triangle must contain both visible ink and bare paper.
				const darkened = off.filter((pixel, i) => pixel - on[i] > 24).length;
				const uncovered = off.filter((pixel, i) => Math.abs(pixel - on[i]) < 3).length;
				expect(darkened).toBeGreaterThan(50);
				expect(uncovered).toBeGreaterThan(50);
				await page.locator('canvas').screenshot({
					path: testInfo.outputPath(`${path.toLowerCase()}-${bearing}.png`)
				});
			}
		}
		expect(await page.evaluate(() => window.hatchFixture.errors)).toEqual([]);
	}
);
