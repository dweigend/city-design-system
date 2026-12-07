import { defaults } from '../../../config/stage';
import { Color, type Scene } from 'three/webgpu';
import {
	clearGlazingOpacity,
	type Display,
	type Drawable,
	type Surface,
	type SurfaceRole
} from '../surface';
import type { createContent } from './content';
import { verticalTransform } from './dissection';
import type { strokeMaterials } from './edges';
import { readColors, readDisplay, readStagePresentation } from './material';
import type { drawingPalette } from './tone';

type FillTone = 'authored' | 'drawing' | 'structure' | 'hull' | 'veil';
type Treatment = 'pencil' | 'ghost';

const authored = { pencil: 'authored', ghost: 'authored' } as const;
const surfaceTones = {
	body: { pencil: 'drawing', ghost: 'hull' },
	structure: { pencil: 'structure', ghost: 'structure' },
	flow: authored,
	accent: authored,
	diagnostic: authored,
	ground: { pencil: 'drawing', ghost: 'veil' }
} as const satisfies Record<SurfaceRole, Record<Treatment, FillTone>>;

function readSurfaceTone(
	{ finish, preserveColor, surfaceRole }: Surface,
	treatment: Treatment
): FillTone {
	if (surfaceRole) return surfaceTones[surfaceRole][treatment];
	if (preserveColor) return 'authored';
	if (finish === 'terrain') return treatment === 'ghost' ? 'veil' : 'authored';
	return surfaceTones.body[treatment];
}

/** Resolves the fill treatment before visibility, author opacity and stage shading. */
export function readSurfacePresentation(display: Display, hull: number) {
	const { treatment } = readStagePresentation(display);
	const model = readDisplay('normal');
	return (surface: Surface): { opacity: number; tone: FillTone } => {
		const { finish, preserveColor, surfaceRole } = surface;
		const opacity = model(finish, hull).opacity;
		if (treatment === 'solid' || finish === 'line' || finish === 'shadow')
			return { opacity, tone: 'authored' };
		const tone = readSurfaceTone(surface, treatment);
		const veiled =
			treatment === 'ghost' && (isPaper(tone) || (surfaceRole === undefined && preserveColor));
		const veil =
			surface.opacity === clearGlazingOpacity ? hull * defaults.stageGlazingHullShare : hull;
		return { opacity: veiled ? veil : opacity, tone };
	};
}

function isPaper(tone: FillTone) {
	return tone === 'drawing' || tone === 'hull' || tone === 'veil';
}

function readFillOpacity(
	drawable: Drawable,
	hasFill: boolean,
	visible: boolean,
	usePaper: boolean,
	opacity: number,
	css: CSSStyleDeclaration
) {
	if (!visible || !hasFill || drawable.fillVisible === false) return 0;
	if (drawable.finish === 'shadow') return 1;
	const alpha =
		!usePaper && drawable.opacity
			? Number(css.getPropertyValue(drawable.opacity) || opacity)
			: opacity;
	return (drawable.fillAlpha ?? 1) * alpha;
}

function paintFill(
	tint: Color,
	drawable: Drawable,
	tone: FillTone,
	color: ReturnType<typeof readColors>,
	dark: boolean
) {
	switch (tone) {
		case 'drawing':
			return tint.copy(color('--stage-drawing-fill'));
		case 'structure':
			return tint.copy(color('--stage-structure-fill'));
		case 'hull':
			return tint.copy(color('--stage-hull-fill'));
		case 'veil':
			return tint
				.copy(color('--paper'))
				.lerp(color('--ink'), defaults.stagePaperTintInkShare[Number(dark)]);
		case 'authored':
			if (drawable.finish === 'shadow')
				return tint.copy(color('--paper')).lerp(color(drawable.color), drawable.fillAlpha ?? 1);
			tint.copy(color(drawable.color));
			if (drawable.colorMix) tint.lerp(color(drawable.colorMix.token), drawable.colorMix.amount);
			return tint;
	}
}

function readStrokeColor(
	drawable: Drawable,
	tone: FillTone,
	ink: Color,
	color: ReturnType<typeof readColors>
) {
	if (tone === 'structure') return color('--stage-structure-stroke');
	if (isPaper(tone) && (drawable.stroke || drawable.strokeSegments)) return ink;
	return color(drawable.stroke?.color ?? drawable.color);
}

/** Keeps the dark Transparency hull linework subordinate to structure and flow strokes. */
export function readStrokeOpacity(drawable: Drawable, display: Display, dark: boolean) {
	if (drawable.visible === false) return 0;
	const opacity = drawable.stroke?.opacity ?? 1;
	const body =
		drawable.surfaceRole === 'body' ||
		(drawable.surfaceRole === undefined && !drawable.preserveColor);
	return dark && display === 'transparency' && body
		? opacity * defaults.stageDarkHullStrokeShare
		: opacity;
}

function hasVeil(drawable: Drawable, opacity: number) {
	return opacity > 0 && opacity < 1 && drawable.occlude === true;
}

export function createStyle(
	canvas: HTMLCanvasElement,
	content: ReturnType<typeof createContent>,
	palette: ReturnType<typeof drawingPalette>,
	strokes: ReturnType<typeof strokeMaterials>,
	scene: Scene,
	landscape: boolean
) {
	let colors: ReturnType<typeof readColors>;
	let css: CSSStyleDeclaration;
	let previousDark: boolean | undefined;
	let previousScheme: string | undefined;
	let previousDisplay: Display | undefined;
	const tint = new Color();
	palette.groundZ.onRenderUpdate(() => content.ground?.groundZ ?? 0);
	return (display: Display, dark: boolean, scheme?: string) => {
		const themeChanged = previousDark !== dark || previousScheme !== scheme;
		if (themeChanged) {
			css = getComputedStyle(canvas);
			colors = readColors(css, canvas.ownerDocument);
			previousDark = dark;
			previousScheme = scheme;
		}
		const changed = themeChanged || previousDisplay !== display;
		previousDisplay = display;
		const color = colors;
		const paper = color('--paper');
		const hull = Number(css.getPropertyValue('--alpha-hull'));
		const treatment = readStagePresentation(display).treatment;
		const ink = color(treatment === 'pencil' ? '--ink' : '--ink-2');
		if (changed) {
			scene.background = paper;
			palette.ink.value.copy(ink);
			strokes.outer.color.copy(ink);
			strokes.crease.color.copy(ink);
			if (landscape)
				strokes.crease.color.lerp(paper, defaults.stageLandscapeCreasePaperShare[Number(dark)]);
			strokes.ground.color.copy(paper).lerp(ink, defaults.stageGroundInkShare);
			palette.dark.value = Number(dark);
			palette.hull.value = Number(treatment === 'ghost');
			palette.pencil.value = Number(treatment === 'pencil');
		}
		const ground = content.ground;
		if (ground) {
			ground.shadow.material.color
				.copy(paper)
				.lerp(
					color(dark ? '--ground-shadow' : '--model-ink'),
					defaults.stageGroundShadowInkShare[Number(dark)]
				);
			ground.coverage.value =
				treatment === 'solid' ? 1 : defaults.stagePaperShadowShare[Number(treatment === 'ghost')];
		}
		const style = readSurfacePresentation(display, hull);
		content.update((drawable: Drawable, hasFill) => {
			const { opacity: displayOpacity, tone } = style(drawable);
			const clearPane = tone === 'drawing' && drawable.opacity === clearGlazingOpacity;
			const usePaper = isPaper(tone) && !clearPane;
			const visible = drawable.visible !== false;
			const opacity = readFillOpacity(drawable, hasFill, visible, usePaper, displayOpacity, css);
			const stroke = drawable.stroke;
			return {
				color: paintFill(tint, drawable, tone, color, dark),
				strokeColor: readStrokeColor(drawable, tone, ink, color),
				opacity,
				strokeOpacity: readStrokeOpacity(drawable, display, dark),
				width: stroke?.width ?? 1,
				hidden: stroke?.hidden ?? 0,
				recede: stroke?.recede ?? 0,
				visible,
				veil: hasVeil(drawable, opacity),
				...verticalTransform(drawable.vertical)
			};
		}, changed);
	};
}
