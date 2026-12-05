// From the repo root, run the full capture inside one sg render / heavy-slot command.
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({
	options: { out: { type: 'string' }, metrics: { type: 'string' }, port: { type: 'string' } }
});
const port = Number(values.port);
if (!values.out || !values.metrics || !Number.isInteger(port) || port < 1 || port > 65535)
	throw new Error(
		'Usage: node render-sheet.mjs --out <pngPath> --metrics <jsonPath> --port <port>'
	);

const metrics = JSON.parse(await readFile(values.metrics, 'utf8'));
const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
const rows = new Map(metrics.seeds.map((row) => [row.seed, row]));
if (
	metrics.seeds.length !== seeds.length ||
	seeds.some((seed) => {
		const row = rows.get(seed);
		return (
			!row ||
			typeof row.pass !== 'boolean' ||
			typeof row.hasSpanningElement !== 'boolean' ||
			!Number.isInteger(row.volumeCount) ||
			!Number.isInteger(row.piercingCount)
		);
	})
)
	throw new Error('Expected metrics for all twelve seeds from run-check.ts');

const out = resolve(values.out);
await mkdir(dirname(out), { recursive: true });
const work = await mkdtemp(join(tmpdir(), 'nest3-sheet-'));
const run = promisify(execFile);
const origin = `http://localhost:${port}`;
const viewport = { width: 1440, height: 900 };
let browser;
let server;
let serverDone;
const controller = new AbortController();
const interrupt = () => controller.abort(new Error('Capture interrupted'));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, interrupt);

function stopPreview(signal) {
	if (!server?.pid) return;
	try {
		process.kill(-server.pid, signal);
	} catch (error) {
		if (error.code !== 'ESRCH') throw error;
	}
}

let closeBrowserOnAbort;
try {
	server = spawn('bunx', ['vite', 'preview', '--port', String(port), '--strictPort'], {
		detached: true,
		stdio: ['ignore', 'pipe', 'inherit']
	});
	serverDone = new Promise((resolve) => {
		server.once('close', resolve);
		server.once('error', resolve);
	});
	const listening = new Promise((resolve, reject) => {
		let output = '';
		server.once('error', reject);
		server.once('exit', (code) => reject(new Error(`Vite preview exited with code ${code}`)));
		server.stdout.on('data', (chunk) => {
			process.stdout.write(chunk);
			output += chunk;
			if (output.includes('Local:')) resolve();
		});
	});
	const startup = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
	await Promise.race([
		listening,
		once(startup, 'abort').then(() => {
			throw startup.reason;
		})
	]);

	browser = await chromium.launch({
		args: [
			'--use-angle=vulkan',
			'--use-vulkan=native',
			'--enable-features=Vulkan',
			'--enable-unsafe-webgpu',
			'--ignore-gpu-blocklist'
		],
		ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
		channel: 'chrome',
		env: { ...process.env, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/radeon_icd.json' }
	});
	closeBrowserOnAbort = () => browser.close().catch(() => {});
	controller.signal.addEventListener('abort', closeBrowserOnAbort, { once: true });
	controller.signal.throwIfAborted();

	const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const tiles = [];
	for (const seed of seeds) {
		controller.signal.throwIfAborted();
		errors.length = 0;
		const id = `nest3-s${seed}`;
		const response = await page.goto(`${origin}/architecture/modules?specimen=${id}`, {
			waitUntil: 'networkidle'
		});
		if (!response?.ok()) throw new Error(`${id}: HTTP ${response?.status()}`);
		const canvas = await page.waitForSelector('canvas[data-stage-ready="true"]', {
			timeout: 60_000
		});
		await page.waitForTimeout(3000);
		const adapter = await canvas.getAttribute('data-stage-adapter');
		if ((await canvas.getAttribute('data-stage-hardware')) !== 'true')
			throw new Error(`${id}: expected hardware WebGPU, received ${adapter ?? 'no adapter'}`);
		if (errors.length) throw new Error(`${id}: ${errors.join('; ')}`);
		const box = await canvas.boundingBox();
		if (!box?.width || !box.height) throw new Error(`${id}: empty canvas`);
		const shot = join(work, `s${seed}.png`);
		const tile = join(work, `tile-${seed}.png`);
		await page.screenshot({ path: shot, clip: box });
		const { pass, volumeCount, piercingCount, hasSpanningElement } = rows.get(seed);
		const label = `s${seed} | ${pass ? 'PASS' : 'FAIL'} | ${volumeCount}v/${piercingCount}p${hasSpanningElement ? ' | span' : ''}`;
		await run(
			'magick',
			[
				shot,
				'-resize',
				'360x225^',
				'-gravity',
				'center',
				'-extent',
				'360x225',
				'-background',
				pass ? '#23483d' : '#643934',
				'-gravity',
				'south',
				'-splice',
				'0x28',
				'-font',
				'DejaVu-Sans',
				'-pointsize',
				'15',
				'-fill',
				'white',
				'-annotate',
				'+0+5',
				label,
				tile
			],
			{ signal: controller.signal }
		);
		tiles.push(tile);
		process.stdout.write(`${id}: ${adapter}\n`);
	}
	await run(
		'montage',
		[...tiles, '-tile', '4x3', '-geometry', '+4+4', '-background', '#f4f1ed', `png:${out}`],
		{ signal: controller.signal }
	);
	process.stdout.write(`Contact sheet: ${out}\n`);
} finally {
	controller.signal.removeEventListener('abort', closeBrowserOnAbort ?? interrupt);
	try {
		await browser?.close();
	} finally {
		stopPreview('SIGTERM');
		if (serverDone) {
			const killed = new AbortController();
			try {
				await Promise.race([
					serverDone,
					delay(2_000, undefined, { signal: killed.signal }).then(() => stopPreview('SIGKILL'))
				]);
				await serverDone;
			} finally {
				killed.abort();
			}
		}
		await rm(work, { recursive: true, force: true });
		for (const signal of ['SIGINT', 'SIGTERM']) process.removeListener(signal, interrupt);
	}
}
