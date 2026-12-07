import { defaults } from '../../../config/architecture-study';
import { crossProduct, scaled, sum, unitVector, type Vec3 } from '../../core/geometry';
import type { Shape } from '../../core/object';
import { readLoopCenter } from '../../domain/address-space';
import { readFacing, type BodyPatch, type ModuleBody } from '../../domain/module-body';
import { readSpanLoft } from '../../domain/module-connection';
import type { ResolvedDockBearing } from '../../world/architecture-structure';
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

function dockShape({ core, contact, throughM }: ResolvedDockBearing): Shape {
	const { normal } = core.frame;
	const half = /* Exact arithmetic: midpoint and half extents. */ 0.5;
	const embedM = defaults.specimenCollarEmbedM;
	const widthM = defaults.specimenCollarWidthM;
	const depthM = defaults.specimenCollarDepthM;
	if (normal[2] === 0)
		return {
			kind: 'box',
			center: sum(contact, scaled(normal, throughM * half)),
			size: [throughM + embedM, widthM, depthM],
			rotation: Math.atan2(normal[1], normal[0])
		};
	const up: Vec3 = /* Exact arithmetic: world vertical direction. */ [0, 0, 1];
	const across = unitVector(crossProduct(up, normal));
	const vertical = crossProduct(normal, across);
	const corners = [
		[-half, -half],
		[half, -half],
		[half, half],
		[-half, half]
	].map(([u, v]) => sum(scaled(across, u * widthM), scaled(vertical, v * depthM)));
	const loop = (reach: number) =>
		corners.map((corner) => sum(sum(contact, corner), scaled(normal, reach)));
	const faces = readSpanLoft(loop(-embedM * half), loop(throughM + embedM * half));
	return {
		kind: 'mesh',
		positions: faces.flat(/* Exact arithmetic: flatten faces and XYZ points into coordinates. */ 2),
		// The loft has two quadrilateral caps and four quadrilateral sides.
		indices: faces.flatMap((_, index) => {
			const quadSize = /* Exact arithmetic: vertices per loft face. */ 4;
			const first = index * quadSize;
			const [, b, c, d] = /* Exact arithmetic: corner offsets in the face. */ [0, 1, 2, 3];
			return [first, first + b, first + c, first, first + c, first + d];
		})
	};
}

function projectDock(dock: ResolvedDockBearing): Drawable {
	return { id: `socket-collar/${dock.id}`, ...surface('--model-cork'), shape: dockShape(dock) };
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
	docks: readonly ResolvedDockBearing[] = []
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
