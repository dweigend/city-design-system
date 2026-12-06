import { expect, test } from 'bun:test';
import * as appearance from '../material';
import { createClad, familyNames, readFamily, type Patch } from '../../domain/material';
import { functionColourDistance, sedimentLightnessGap } from '../material';
import {
	existing,
	litAcrylicSurface,
	modelTones,
	paintClad,
	readMaterialSurface,
	readModelSurface,
	roofSurfaces
} from './index';

const css = await Bun.file(new URL('../../../app.css', import.meta.url)).text();
const block = (selector: string) => {
	const start = css.indexOf(selector);
	return css.slice(start, css.indexOf('\n}', start));
};
const lightTheme = block(':root,');
const dark = block("[data-theme='dark'] {");
const defined = (text: string, token: string) => new RegExp(`^\\s*${token}:`, 'm').test(text);

type Lab = [number, number, number];

const declared = (text: string, token: string) =>
	new RegExp(`^\\s*${token}:\\s*(.+);$`, 'm').exec(text)?.[1];
const fromLch = (l: number, c: number, h: number): Lab => {
	const radians = (h * Math.PI) / 180;
	return [l, c * Math.cos(radians), c * Math.sin(radians)];
};

/**
 * A token of one theme as Oklab, following ladder steps (`var`), relative chroma
 * (`oklch(from …)`) and Oklab mixes; a token the theme leaves out comes from the light theme.
 */
function oklab(text: string, token: string): Lab | undefined {
	const value = declared(text, token) ?? declared(lightTheme, token);
	if (!value) return undefined;
	const resolve = (name: string) => oklab(text, name);
	const literal = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value);
	if (literal) {
		const [l, c, h] = literal.slice(1).map(Number);
		return fromLch(l, c, h);
	}
	const reference = /^var\((--[\w-]+)\)$/.exec(value);
	if (reference) return resolve(reference[1]);
	const relative = /^oklch\(from var\((--[\w-]+)\) l (?:calc\(c \* ([\d.]+)\)|([\d.]+)) h\)$/.exec(
		value
	);
	if (relative) {
		const base = resolve(relative[1]);
		if (!base) return undefined;
		const chroma = Math.hypot(base[1], base[2]);
		const c = relative[2] ? chroma * Number(relative[2]) : Number(relative[3]);
		return [base[0], (base[1] / chroma) * c, (base[2] / chroma) * c];
	}
	const mix =
		/^color-mix\(in oklab, var\((--[\w-]+)\)(?: ([\d.]+)%)?, var\((--[\w-]+)\)(?: ([\d.]+)%)?\)$/.exec(
			value
		);
	if (mix) {
		const [first, second] = [resolve(mix[1]), resolve(mix[3])];
		if (!first || !second) return undefined;
		const share = mix[2] ? Number(mix[2]) / 100 : mix[4] ? 1 - Number(mix[4]) / 100 : 0.5;
		return first.map((component, i) => component * share + second[i] * (1 - share)) as Lab;
	}
	return undefined;
}

const flows = ['--cat-living', '--cat-health', '--cat-mobility', '--cat-business', '--cat-nature'];
const tones = (theme: string) => modelTones.map((tone) => `--model-${tone}`).concat(theme);

test('the palette is complete for every family, slot, tone and display, in light and dark', () => {
	for (const family of familyNames)
		for (const slot of readFamily(family).slots)
			for (const tone of [undefined, ...modelTones])
				for (const display of ['normal', 'transparency'] as const) {
					const { color, opacity } = readMaterialSurface(family, slot, display, tone);
					expect(defined(lightTheme, color)).toBe(true);
					if (color.startsWith('--model-'))
						expect({ color, dark: defined(dark, color) }).toEqual({ color, dark: true });
					if (opacity) expect(defined(lightTheme, opacity)).toBe(true);
				}
	for (const display of ['normal', 'transparency'] as const) {
		expect(() => readMaterialSurface('board', 'mark', display)).toThrow(RangeError);
		expect(() => readMaterialSurface('board', 'toString' as never, display)).toThrow(RangeError);
		expect(() => readMaterialSurface('toString' as never, 'face', display)).toThrow(RangeError);
		expect(() => readMaterialSurface('board', 'face', display, 'teal' as never)).toThrow(
			RangeError
		);
	}
});

function expectColourDistance(theme: string, a: string, b: string, fallback = false, context = '') {
	const colour = (token: string) =>
		oklab(theme, token) ?? (fallback ? oklab(lightTheme, token) : undefined);
	const first = colour(a);
	const second = colour(b);
	if (!first || !second) throw new Error(`Missing palette color ${!first ? a : b}`);
	const distance = Math.hypot(...first.map((component, i) => component - second[i]));
	expect(distance, `${context}${a} vs ${b}`).toBeGreaterThanOrEqual(functionColourDistance);
}

test('every model tone stays the configured distance from every flow colour in both themes', () => {
	for (const theme of [lightTheme, dark])
		for (const tone of modelTones)
			for (const flow of flows) expectColourDistance(theme, `--model-${tone}`, flow);
});

test('lit acrylic uses a dedicated glass tone distinct from all flow colors in both themes', () => {
	expect(readMaterialSurface('acrylic', 'face', 'normal')).toBe(litAcrylicSurface);
	expect(litAcrylicSurface).toMatchObject({
		color: '--model-acrylic-lit',
		finish: 'glass',
		flat: true,
		surfaceRole: 'body'
	});
	for (const slot of ['face', 'mark'] as const)
		expect(readMaterialSurface('acrylic', slot, 'transparency')).toMatchObject({
			color: '--stock-veil',
			finish: 'glass',
			flat: true
		});
	for (const theme of [lightTheme, dark]) {
		expect(defined(theme, litAcrylicSurface.color)).toBe(true);
		for (const flow of flows) expectColourDistance(theme, litAcrylicSurface.color, flow);
	}
});

test('roof occupancy and clear glazing stay distinct from flow colors in both themes', () => {
	for (const theme of [lightTheme, dark]) {
		for (const { color } of Object.values(roofSurfaces)) {
			for (const flow of flows) expectColourDistance(theme, color, flow);
		}
		for (const flow of flows) expectColourDistance(theme, '--model-glazing', flow);
	}
	expect(roofSurfaces.greenery.grain).toBeDefined();
	expect(roofSurfaces.solar.finish).toBe('gloss');
});

const studyBodies = ['body-1', 'body-2', 'body-3', 'body-4'].map((role) => `--scheme-${role}`);
const studyRoles = ['guest', 'span', 'port', 'shell', 'coping', 'recess', 'structure'].map(
	(role) => `--scheme-${role}`
);

const schemes = ['workshop', 'facet', 'pastel', 'gradient', 'graphite'] as const;
const transparencyAccents = [
	'--scheme-span',
	'--scheme-port',
	'--scheme-selected',
	'--scheme-diagnostic'
];

function studyPalette(scheme: (typeof schemes)[number], theme: string) {
	const selector = `[data-scheme='${scheme}'] {`;
	const paint = block(`\n${selector}`);
	const shade = block(`[data-theme='dark']${selector}`);
	expect(defined(shade, '--scheme-lightness-shift')).toBe(true);
	const shift = theme ? Number(declared(shade, '--scheme-lightness-shift')) : 0;
	const tones = paint.replaceAll(
		/calc\(([\d.]+) \+ var\(--scheme-lightness-shift\)\)/g,
		(_, lightness: string) => String(Number(lightness) + shift)
	);
	return { paint, palette: `${tones}\n${theme}` };
}

test.each(schemes)(
	'%s has distinct module tones and keeps the global palette in both themes',
	(scheme) => {
		for (const theme of ['', dark]) {
			const { paint, palette } = studyPalette(scheme, theme);
			for (const token of [...studyBodies, ...studyRoles]) {
				expect(defined(lightTheme, token)).toBe(true);
				expect(defined(paint, token)).toBe(true);
				expect(oklab(palette, token)).toBeDefined();
			}
			for (const token of ['--paper', '--ink', ...flows])
				expect(oklab(palette, token)).toEqual(oklab(theme, token));
			const bodyColors = [...studyBodies, '--scheme-guest'];
			for (const [index, color] of bodyColors.entries())
				for (const other of [...bodyColors.slice(index + 1), ...flows])
					expectColourDistance(palette, color, other);
			expectColourDistance(palette, '--scheme-span', '--scheme-port');
		}
	}
);

test.each(schemes)('%s Transparency accents stay separated from all five flows', (scheme) => {
	for (const [name, theme] of [
		['light', ''],
		['dark', dark]
	] as const) {
		const { palette } = studyPalette(scheme, theme);
		for (const token of transparencyAccents)
			for (const flow of flows)
				expectColourDistance(palette, token, flow, false, `${scheme} ${name} `);
	}
});

test('stage hull and structural tones resolve in both themes', () => {
	for (const theme of ['', dark]) {
		const hull = oklab(theme, '--stage-hull-fill');
		const structure = oklab(theme, '--stage-structure-fill');
		const edge = oklab(theme, '--stage-structure-stroke');
		if (!hull || !structure || !edge) throw new Error('Missing a stage tone');
		expect(hull[0]).toBeGreaterThan(structure[0]);
	}
});

test('public-space focus stays distinct from path pink, flow colors and model surfaces', () => {
	expect(lightTheme).toMatch(/--path:\s*var\(--cat-business\)/);
	for (const theme of [lightTheme, dark]) {
		expect(oklab(theme, '--house-public')).toBeDefined();
		for (const token of [...flows, ...tones('--body-living'), '--cat-foliage'])
			expectColourDistance(theme, '--house-public', token, true);
	}
});

test('model materials use model tones only, and the transparency view is neutral', () => {
	for (const family of familyNames)
		for (const slot of readFamily(family).slots) {
			const { color } = readMaterialSurface(family, slot, 'normal');
			expect(color).toMatch(/^--model-/);
			expect(flows).not.toContain(color);
			expect(readMaterialSurface(family, slot, 'transparency').color).toMatch(/^--stock-/);
		}
	expect(readModelSurface({ family: 'board', tone: 'blue' }, 'normal').color).toBe('--model-blue');
	expect(readModelSurface({ family: 'cork' }, 'normal').grain).toBeDefined();
	expect(readModelSurface({ family: 'cork' }, 'normal', false).grain).toBeUndefined();
});

/** Every declaration of every rule whose selector starts with the dark theme. */
const darkDeclarations = [...css.matchAll(/^\[data-theme='dark'\][^{]*\{([^}]*)\}/gm)].flatMap(
	([, body]) =>
		[...body.matchAll(/^\s*([\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => ({ name, value }))
);
/** Words a colour value may hold besides custom properties: functions, spaces and channels. */
const colourWords = new Set([
	'var',
	'calc',
	'oklch',
	'oklab',
	'from',
	'in',
	'color-mix',
	'srgb',
	'srgb-linear',
	'transparent',
	'currentColor',
	'l',
	'c',
	'h'
]);

test('every dark colour is a ladder step: no literal, hex or named colour in any dark rule', () => {
	expect(darkDeclarations.length).toBeGreaterThan(40);
	for (const { name, value } of darkDeclarations) {
		if (name === 'color-scheme') continue;
		const words = value
			.replace(/var\(--[\w-]+\)/g, '')
			.match(/[a-z][\w-]*/gi)
			?.filter((word) => !colourWords.has(word));
		const literal = /#[\da-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch)\(|\boklch\(\s*[\d.]/i.test(
			value
		);
		expect({ name, value, literal, words: words ?? [] }).toEqual({
			name,
			value,
			literal: false,
			words: []
		});
	}
	for (const token of [...flows, ...tones('--model-ink'), '--paper', '--ink', '--blueprint'])
		for (const theme of [lightTheme, dark])
			expect({ token, resolved: oklab(theme, token) !== undefined }).toEqual({
				token,
				resolved: true
			});
});

test('neighbouring sediment bands keep the configured lightness step in both themes', () => {
	const bands = ['bedrock', 'limestone', 'sandstone', 'humus'].map((band) => `--sediment-${band}`);
	for (const [name, theme] of [
		['light', lightTheme],
		['dark', dark]
	] as const)
		for (const [i, token] of bands.slice(1).entries()) {
			const [below, above] = [oklab(theme, bands[i]), oklab(theme, token)];
			if (!below || !above) throw new Error(`Missing ${bands[i]} or ${token}`);
			const gap = Math.abs(above[0] - below[0]);
			expect({ name, token, apart: gap >= sedimentLightnessGap }).toEqual({
				name,
				token,
				apart: true
			});
		}
});

const patch: Patch = {
	origin: [0, 0, 0],
	across: [1, 0, 0],
	normal: [0, -1, 0],
	size: [2, 2],
	thickness: 0.1,
	budget: 6000
};
const object = { id: 'wall-run', footprint: { width: 4, depth: 1 }, anchors: [] };

test('paints marks added by a custom recipe on a plain family', () => {
	const clad = createClad(object, [
		{
			role: 'panel',
			family: 'board',
			patch,
			recipe: { pattern: 'stripe', params: { pitch: 1, share: 0.25 } }
		}
	]);
	expect(paintClad(clad, 'normal').find(({ id }) => id === 'panel/mark')?.color).toBe(
		'--model-ink'
	);
	expect(paintClad(clad, 'transparency').find(({ id }) => id === 'panel/mark')?.color).toBe(
		'--stock-line'
	);
});

test('one role paints tinted boards by tone and stripes with unoutlined marks', () => {
	const clad = createClad(object, [
		{ role: 'wall', family: 'board', tone: 'blue', patch },
		{ role: 'wall', family: 'stripe', patch: { ...patch, origin: [2, 0, 0] } },
		{ role: 'wall', family: 'board', tone: 'yellow', patch: { ...patch, origin: [4, 0, 0] } }
	]);
	const normal = paintClad(clad, 'normal');
	expect(clad.groups.map(({ family, tone }) => [family, tone])).toEqual([
		['board', 'blue'],
		['stripe', undefined],
		['board', 'yellow']
	]);
	expect(normal.find(({ id }) => id === 'wall/face')).toMatchObject({ color: '--model-blue' });
	expect(normal.find(({ id }) => id === 'wall/1/mark')).toMatchObject({
		color: '--model-ink',
		strokeSegments: []
	});
	expect(normal.find(({ id }) => id === 'wall/2/face')).toMatchObject({ color: '--model-yellow' });
	const veiled = paintClad(clad, 'transparency');
	for (const [id, color] of [
		['wall/face', '--stock-veil'],
		['wall/1/mark', '--stock-line']
	])
		expect(veiled.find((drawable) => drawable.id === id)).toMatchObject({
			color,
			preserveColor: true
		});
});

test('grain shows only near; pencil hatching and joint lines survive beside another level', () => {
	const cork = createClad(object, [{ role: 'wall', family: 'cork', patch }], { level: 'near' });
	expect(paintClad(cork, 'normal')[0].grain).toBeDefined();
	const mid = createClad(object, [{ role: 'wall', family: 'cork', patch }], { level: 'mid' });
	expect(paintClad(mid, 'normal')[0].grain).toBeUndefined();
	const wide = { ...patch, size: [8, 7] as const, budget: 6000 };
	const clad = createClad(
		{
			...object,
			slots: ['wall/foot'],
			parts: [
				{
					id: 'footing',
					slot: 'wall/foot',
					shape: { kind: 'box', center: [1, 0, 0], size: [2, 1, 0.1], rotation: 0 }
				}
			]
		},
		[
			{ role: 'wall', family: 'card', patch: wide, level: 'pencil' },
			{ role: 'wall', family: 'card', patch: { ...wide, origin: [8, 0, 0] } }
		],
		{ level: 'mid' }
	);
	expect(() => paintClad(clad, 'normal')).toThrow(/wall\/foot/);
	for (const display of ['normal', 'transparency'] as const) {
		const drawables = paintClad(clad, display, { 'wall/foot': existing.plinth });
		expect(drawables.find(({ id }) => id === 'footing')?.color).toBe(existing.plinth.color);
		expect(drawables.find(({ id }) => id === 'wall/face')).toMatchObject({
			color: '--stock-pencil',
			preserveColor: true,
			hatch: expect.any(Number)
		});
		expect(drawables.find(({ id }) => id === 'wall/1/face')?.hatch).toBeUndefined();
		expect(clad.groups[0].lines.length).toBeGreaterThan(0);
		expect(drawables.at(-1)).toMatchObject({
			id: 'wall/lines',
			fillVisible: false,
			strokeSegments: clad.groups[0].lines
		});
	}
});

test('the scene material entry exposes only appearance settings', () => {
	expect(Object.keys(appearance).sort()).toEqual([
		'functionColourDistance',
		'modelGrain',
		'pencilStroke',
		'sedimentLightnessGap'
	]);
});
