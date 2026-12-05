import { defaults } from '../../../config/architecture-study';
import type { Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import { readFacing, type BodyPatch, type ModuleBody } from '../../domain/module-body';
import type { DockBearing } from '../../world/architecture-structure';
import type { Drawable, Surface } from '../surface';
import { moduleStudySurfaces } from './module-surfaces';

const finishes = {
	stone: '--model-cream',
	rose: '--model-pink',
	chalk: '--model-white',
	'glazed-crown': '--model-white',
	spindle: '--cobalt-900',
	canary: '--amber-300',
	moss: '--model-canopy',
	'moss-slab': '--model-canopy',
	'chalk-slab': '--model-cream',
	'copper-slab': '--model-cork'
} as const;

/** Appearance slot of an addressed specimen body. */
export type SpecimenMassSlot = keyof typeof finishes;

const surface = (color: Surface['color']): Surface => ({
	color,
	finish: 'matte',
	preserveColor: true
});

function projectBody(part: Drawable, slot: SpecimenMassSlot): Drawable {
	const { shape } = part;
	const painted = { ...part, ...surface(finishes[slot]) };
	if (!slot.endsWith('-slab') || shape.kind !== 'mesh') return painted;
	const heights = shape.positions.filter(
		(_, index) =>
			index % /* Exact arithmetic: three components per XYZ point. */ 3 ===
			/* Exact arithmetic: Z axis index. */ 2
	);
	const center = (Math.min(...heights) + Math.max(...heights)) / 2;
	// Reserve the whole bay for bearings and clearance while drawing a thin centred tray.
	return {
		...painted,
		shape: {
			...shape,
			positions: shape.positions.map((value, index) =>
				index % /* Exact arithmetic: three components per XYZ point. */ 3 ===
				/* Exact arithmetic: Z axis index. */ 2
					? center + (value - center) * defaults.specimenSlabDepthRatio
					: value
			)
		}
	};
}

function projectDock({ id, core, port }: DockBearing): Drawable {
	const a = core.frame.origin;
	const b = port.frame.origin;
	const center: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
	const throughM = Math.hypot(a[0] - b[0], a[1] - b[1]);
	const embedM = defaults.specimenCollarEmbedM;
	const widthM = defaults.specimenCollarWidthM;
	const depthM = defaults.specimenCollarDepthM;
	const alongX = Math.abs(core.frame.normal[0]) > Math.abs(core.frame.normal[1]);
	return {
		id: `socket-collar/${id}`,
		...surface('--model-cork'),
		shape: {
			kind: 'box',
			center,
			size: alongX ? [throughM + embedM, widthM, depthM] : [widthM, throughM + embedM, depthM],
			rotation: /* Exact arithmetic: collar follows the plan axes. */ 0
		}
	};
}

/** Pale panels set back from the edges of each addressed side face, leaving pale mullions and
 * the floor rims legible at the specimen's viewing distance. */
function projectCrownPanel(bodyId: string, patch: BodyPatch): Drawable {
	const { inset, vertices, triangles, normal } = patch;
	const center = readLoopCenter(inset);
	const positions = inset.flatMap((point) =>
		point.map((value, axis) => {
			const ratio =
				axis === /* Exact arithmetic: Z axis index. */ 2
					? defaults.specimenPanelHeightRatio
					: defaults.specimenPanelWidthRatio;
			return (
				center[axis] + (value - center[axis]) * ratio + normal[axis] * defaults.specimenPanelOffsetM
			);
		})
	);
	return {
		id: `panel/${bodyId}/${patch.id}`,
		...surface('--cobalt-100'),
		shape: {
			kind: 'mesh',
			positions,
			indices: triangles.flatMap((face) => face.map((id) => vertices.indexOf(id)))
		}
	};
}

/** Applies specimen finishes and draws the installed collars at the actual paired sockets. */
export function projectSpecimenMassing(
	parts: readonly Drawable[],
	geometry: readonly ModuleBody[],
	slots: Readonly<Record<string, SpecimenMassSlot>>,
	docks: readonly DockBearing[] = []
) {
	const bodies = new Map(Object.entries(slots).map(([id, slot]) => [`module/${id}`, slot]));
	const ordinary = new Set(
		parts.filter(({ color }) => color === moduleStudySurfaces.module.color).map(({ id }) => id)
	);
	return [
		...parts.map((part) => {
			const slot = bodies.get(part.id);
			return slot && ordinary.has(part.id) ? projectBody(part, slot) : part;
		}),
		...geometry.flatMap(({ id, patches }) =>
			slots[id] === 'glazed-crown' && ordinary.has(`module/${id}`)
				? patches
						.filter(({ normal }) => readFacing(normal) === 'side')
						.map((patch) => projectCrownPanel(id, patch))
				: []
		),
		...docks.map(projectDock)
	];
}
