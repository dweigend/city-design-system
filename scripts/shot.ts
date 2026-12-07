import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { rendererOptions } from './browser/renderer';
import { chapterRoutes, studyStageRoutes } from './browser/routes';
import { readShotStage } from './browser/shot-stage';
import { checkoutPreview, findIntegration, git, preview, requireSlot } from './experiment-host';

requireSlot();
const { values, positionals } = parseArgs({
	args: process.argv.slice(2),
	allowPositionals: true,
	options: {
		revision: { type: 'string' },
		before: { type: 'string' },
		reference: { type: 'string' },
		url: { type: 'string' },
		size: { type: 'string' },
		port: { type: 'string' },
		software: { type: 'boolean', default: false }
	}
});
const port = Number(values.port);
if (values.port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535))
	throw Error('Invalid preview port: ' + values.port);
const checkout = port ? git('.', 'rev-parse', '--show-toplevel') : findIntegration();
const shots = resolve(checkout, '_lokal/rebuild-shots');
const revision = values.revision ?? git(checkout, 'rev-parse', 'HEAD');
const verifyPreview = () =>
	port ? checkoutPreview(checkout, revision, port) : preview(checkout, revision);
const origin = verifyPreview();
const requested = values.url ? new URL(values.url, origin) : undefined;
if (requested && requested.origin !== origin)
	throw Error('URL must match the verified preview at ' + origin);
const defaultRoutes = !positionals.length && !requested && !process.env.SHOT_ROUTE;
const requestedRoutes = positionals.length
	? positionals
	: requested
		? [requested.pathname + requested.search]
		: process.env.SHOT_ROUTE
			? [process.env.SHOT_ROUTE]
			: ['/', '/landscape', '/interface', '/blocks'];
const variants: Record<string, readonly string[]> = {
	'/landscape': ['?view=plan', '?sinuosity=1.04', '?sinuosity=1.28'],
	'/city': [
		'?step=01',
		'?step=02',
		'?step=03&view=plan',
		'?step=03&complexity=0.2',
		'?step=03&complexity=1.0'
	]
};
const stageRoutes = new Set([
	...studyStageRoutes,
	...chapterRoutes.filter(([, count]) => count > 0).map(([route]) => route.split('?')[0])
]);
const routes = requestedRoutes.flatMap((route) =>
	values.size ? [route] : [route, ...(variants[route] ?? []).map((query) => route + query)]
);
const sizes = [
	['phone', 390, 844, 'light'],
	['desktop', 1366, 768, 'light'],
	['dark-desktop', 1366, 768, 'dark'],
	['dark-phone', 390, 844, 'dark']
] as const;
if (values.size && !sizes.some(([size]) => size === values.size))
	throw Error('Unknown shot size: ' + values.size);
const folder = resolve(shots, new Date().toISOString().replaceAll(':', '-'));
const reference = values.reference ? resolve(values.reference) : undefined;

type Capture = { route: string; size: string; image: string; renderer?: string };
type Manifest = { revision: string; records: Capture[] };
function readManifest(directory: string): Manifest | undefined {
	const path = resolve(directory, 'manifest.json');
	if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
}

const parent = git(checkout, 'rev-parse', revision + '^1');
function matchesParent(manifest: Manifest | undefined) {
	return (
		manifest?.revision === parent &&
		routes.every((route) => manifest.records.some((record) => record.route === route))
	);
}
function parentCapture() {
	if (!existsSync(shots)) return;
	return readdirSync(shots)
		.sort()
		.reverse()
		.map((name) => resolve(shots, name))
		.find((directory) => matchesParent(readManifest(directory)));
}
const before = values.before ?? parentCapture();
const previous = before ? readManifest(before) : undefined;
if (before && !matchesParent(previous))
	throw Error('Before must show the first parent of this revision and all requested routes');

mkdirSync(folder, { recursive: true });
const records = [];
const launch = rendererOptions(values.software);
const browser = await chromium.launch({
	...launch,
	args: [`--unsafely-treat-insecure-origin-as-secure=${origin}`, ...(launch.args ?? [])]
});
try {
	for (const route of routes) {
		const url = new URL(route, origin);
		if (url.origin !== origin) throw Error('Expected a local preview route');
		const isCity = url.pathname === '/city';
		const isVariant = (isCity || url.pathname === '/landscape') && url.search.length > 0;
		for (const [size, width, height, theme] of sizes) {
			if (values.size && values.size !== size) continue;
			if (!values.size && isVariant && size !== 'desktop') continue;
			const showChapterMenu = size === 'dark-phone' && url.pathname === '/';
			const defaultDark = defaultRoutes && !values.size && url.pathname !== '/interface';
			if (defaultDark && size === 'dark-phone' && !showChapterMenu) continue;
			const cropStage = isCity && size === 'desktop';
			const deviceScaleFactor = cropStage ? 2 : 1;
			const page = await browser.newPage({
				viewport: { width, height },
				deviceScaleFactor,
				colorScheme: theme,
				reducedMotion: 'reduce'
			});
			try {
				if (!(await page.goto(url.href, { waitUntil: 'networkidle', timeout: 120000 }))?.ok())
					throw Error('Could not open ' + url.href);
				await page.evaluate(async () => {
					await document.fonts.ready;
				});
				const stageViews = page.locator('.stage-view:not(.chapter-explainers .stage-view)');
				if (stageRoutes.has(url.pathname))
					await stageViews.first().waitFor({ state: 'attached', timeout: 15_000 });
				const stages = await stageViews.all();
				const hasStage = stages.length > 0;
				if (defaultDark && size === 'dark-desktop' && !hasStage) continue;
				if (showChapterMenu) {
					await page.getByRole('button', { name: 'Chapters' }).click();
					await page.getByRole('dialog', { name: 'Chapters' }).waitFor();
				}
				const backend = hasStage ? 'webgpu' : 'webgl2';
				const scroll = await page.evaluate(() => ({ left: window.scrollX, top: window.scrollY }));
				const adapters = new Set<string>();
				for (const stage of stages) adapters.add(await readShotStage(stage, values.software));
				await page.evaluate(
					(position) => window.scrollTo({ ...position, behavior: 'instant' }),
					scroll
				);
				const renderer = hasStage ? [...adapters].join(', ') : await page.evaluate(webGlRenderer);
				if (!hasStage && !(values.software ? /swiftshader/i : /amd|radeon/i).test(renderer))
					throw Error('Unexpected WebGL renderer: ' + renderer);

				const key = Buffer.from(route).toString('base64url') + '-' + size;
				const fullImage = key + '-full.png';
				const image = hasStage || theme === 'dark' ? fullImage : key + '.png';
				const current = resolve(folder, image);
				if (theme === 'light')
					await page.screenshot({
						path: resolve(folder, key + '.png'),
						animations: 'disabled',
						scale: 'css'
					});
				await page.screenshot({
					path: resolve(folder, fullImage),
					animations: 'disabled',
					fullPage: true,
					scale: 'css'
				});

				const stageImage = cropStage ? key + '-stage-2x.png' : undefined;
				if (stageImage)
					await stages[0].screenshot({
						path: resolve(folder, stageImage),
						animations: 'disabled',
						scale: 'device'
					});

				const baseline = previous?.records.find((r) => r.route === route && r.size === size);
				const panels = ['-label', 'After · ' + renderer, current];
				if (baseline && before)
					panels.unshift(
						'-label',
						'Before · ' + (baseline.renderer ?? 'Unknown renderer'),
						resolve(before, baseline.image)
					);
				if (reference && theme === 'light') panels.push('-label', 'Reference', reference);
				const sheet = panels.length > 3 ? key + '-sheet.png' : undefined;
				if (sheet) {
					execFileSync('montage', [
						'-font',
						'DejaVu-Sans',
						'-pointsize',
						'18',
						...panels,
						'-geometry',
						width + 'x' + height + '+4+4',
						'-tile',
						'x1',
						resolve(folder, sheet)
					]);
				}
				records.push({
					route,
					finalUrl: page.url(),
					size,
					width,
					height,
					theme,
					chapterMenuOpen: showChapterMenu,
					image,
					fullImage,
					stageImage,
					deviceScaleFactor,
					sheet,
					backend,
					renderer
				});
				console.log(route, size, backend, renderer, current);
			} finally {
				await page.close();
			}
		}
	}
} finally {
	await browser.close();
}
verifyPreview();
const manifest = {
	revision,
	origin,
	before,
	reference,
	reducedMotion: true,
	browser: browser.version(),
	records
};
await Bun.write(resolve(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(folder);

function webGlRenderer() {
	const gl = document.createElement('canvas').getContext('webgl2');
	if (!gl) throw Error('Missing browser WebGL2 context');
	const ext = gl.getExtension('WEBGL_debug_renderer_info');
	if (!ext) throw Error('Missing renderer info');
	gl.clear(gl.COLOR_BUFFER_BIT);
	gl.finish();
	return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
}
