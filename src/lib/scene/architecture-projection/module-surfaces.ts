import type { PlaceableObject } from '../../core/object';
import { defaults as spatialDefaults } from '../../../config/spatial-module-presentation';
import { defaults } from '../../../config/architecture-study';
import type { ArchitecturePartState, ArchitectureSlot } from '../../world/architecture-graph';
import { resolveSurfaces, type Drawable, type Surface } from '../surface';
import { bodySurfaces } from './body-surfaces';

/** Sandbox palette, with white module bodies and orange joint collars (FORM-5). */
export const moduleStudySurfaces = {
	...bodySurfaces,
	module: { ...bodySurfaces.module, color: '--model-white' },
	collar: { ...bodySurfaces.collar, color: '--scheme-collar' }
} as const satisfies Record<ArchitectureSlot, Surface>;

const diagnostic = { finish: 'matte', flat: true, surfaceRole: 'diagnostic' } as const;
const stateSurfaces = {
	selected: { ...diagnostic, color: '--scheme-selected' },
	unsupported: { ...diagnostic, color: '--scheme-diagnostic' },
	ghost: {
		color: '--model-acrylic',
		finish: bodySurfaces.shell.finish,
		surfaceRole: bodySurfaces.shell.surfaceRole,
		grain: bodySurfaces.shell.grain
	},
	rejected: { ...diagnostic, color: '--scheme-diagnostic' }
} as const satisfies Record<ArchitecturePartState, Surface>;

/** Paints the module study's slots, then applies interactive and diagnostic surfaces by part ID. */
export function projectModuleStudyParts(
	object: PlaceableObject,
	stateById?: ReadonlyMap<string, ArchitecturePartState>
): Drawable[] {
	const assignment = Object.fromEntries(
		object.slots.map((slot) => {
			if (!Object.hasOwn(moduleStudySurfaces, slot))
				throw new RangeError(`Missing surface for slot "${slot}"`);
			return [slot, moduleStudySurfaces[slot as ArchitectureSlot]];
		})
	);
	return resolveSurfaces(object, assignment).map((part, index) => {
		const state = stateById?.get(part.id);
		const { slot } = object.parts[index];
		const painted = state ? { id: part.id, shape: part.shape, ...stateSurfaces[state] } : part;
		if (state === 'ghost') return { ...painted, fillAlpha: defaults.moduleGhostOpacity };
		if (slot === 'plinth') return { ...painted, fillAlpha: defaults.sectionFillOpacity };
		return painted;
	});
}

/** Draws the exposed boundary of adjacent empty spatial cells as a faint hairline. */
export function projectSpatialModuleGrowth(strokeSegments: readonly number[]): Drawable {
	const color = '--ink-3';
	return {
		id: 'module-study-growth',
		shape: { kind: 'mesh', positions: [], indices: [] },
		color,
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: {
			color,
			width: spatialDefaults.memberStrokePx,
			opacity: spatialDefaults.ghostStrokeOpacity,
			hidden: /* Exact arithmetic: no strokes behind a body. */ 0
		}
	};
}

const guideColor = '--blueprint';

/** The grid guide of the module study as faint lines (GRID-8): packed XYZ endpoint pairs in
 * meters, drawn without fill and without the lines hidden behind bodies. */
export function projectModuleGuide(
	strokeSegments: readonly number[],
	detail?: 'spatial'
): Drawable {
	return {
		id: 'module-study-guide',
		shape: { kind: 'mesh', positions: [], indices: [] },
		color: guideColor,
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: {
			color: guideColor,
			width: detail === 'spatial' ? spatialDefaults.guideStrokePx : defaults.moduleGuideStrokePx,
			opacity: detail === 'spatial' ? spatialDefaults.guideOpacity : defaults.moduleGuideOpacity,
			hidden: defaults.moduleGuideHiddenOpacity
		}
	};
}
