import type { Drawable } from '../../../../../../lib/scene/surface';
import { readModelSurface } from '../../../../../../lib/scene/surface';
import type { ModelMaterial } from '../../../../../../lib/scene/surface';
import { box } from './solids';
import type { StudySpecimen } from '../../specimen';
import { buildTwinGable, meshOfAll, type TwinGableParams } from './twin-gable';

/** Lab run 06, house th-15: two staggered, interlocked hollow gable shells. */

type Variant = Readonly<{
	id: string;
	label: string;
	params: TwinGableParams;
	tones: Readonly<{ a: ModelMaterial; b: ModelMaterial }>;
	/** Ground board edge length; a wide board keeps its edges out of frame. */
	groundM?: number;
	/** A 1.8 m scale figure in front, as in the reference. */
	figure?: boolean;
}>;

const white: ModelMaterial = { family: 'board', tone: 'white' };
const grey: ModelMaterial = { family: 'card' };

const baseline: TwinGableParams = {
	t: 0.38,
	floor: 0.32,
	a: {
		width: 4.2,
		length: 11,
		eave: 3.1,
		ridge: 6.4,
		skylight: { y0: 2.6, y1: 5.4, u0: 0.32, u1: 0.84 }
	},
	b: {
		y0: 2,
		length: 12.5,
		width: 5.6,
		eave: 2.7,
		ridge: 4.6,
		ridgeX: 1.4,
		leftPitchDeg: 24,
		court: { leftFrom: 3.4, rightFrom: 6.2, rightU: 0.62, rim: 0.7 },
		windows: [
			{ y0: 3.4, y1: 5.2, z0: 0.8, z1: 2.15 },
			{ y0: 13.0, y1: 13.6, z0: 1.0, z1: 2.25 }
		]
	},
	door: { y0: 3.0, y1: 4.1, z0: 0.32, z1: 2.4 }
};

const crisp: TwinGableParams = { ...baseline, crisp: true };

const referenceCuts: TwinGableParams = {
	...crisp,
	a: { ...baseline.a, skylight: { y0: 2.1, y1: 5.1, u0: 0.2, u1: 0.78 } },
	b: { ...baseline.b, court: { leftFrom: 4.0, rightFrom: 6.0, rightU: 0.5, rim: 0.55 } }
};

const framedCourt = { leftFrom: 4.0, rightFrom: 6.0, rightU: 0.5, rim: 0.55, frame: 0.45 };

const framed: TwinGableParams = {
	...referenceCuts,
	t: 0.34,
	floor: 0.28,
	b: { ...referenceCuts.b, court: framedCourt }
};

const variants: readonly Variant[] = [
	{
		id: '06-th-15-r1-a',
		label: 'Baseline: faithful proportions, skylight on A, L-court on B',
		params: baseline,
		tones: { a: white, b: white }
	},
	{
		id: '06-th-15-r1-b',
		label: 'Deeper interlock: B ridge centred and steeper, wide U-court',
		params: {
			...baseline,
			a: { ...baseline.a, ridge: 6.8, skylight: { y0: 2.2, y1: 6.0, u0: 0.22, u1: 0.88 } },
			b: {
				...baseline.b,
				ridgeX: 2.4,
				ridge: 5.0,
				leftPitchDeg: 32,
				court: { leftFrom: 4.4, rightFrom: 4.4, rightU: 0.45, rim: 0.5 }
			}
		},
		tones: { a: white, b: white }
	},
	{
		id: '06-th-15-r1-c',
		label: 'Long stagger: B 3.2 m back, short A, big windows, deep court',
		params: {
			...baseline,
			a: { ...baseline.a, length: 9.6, skylight: { y0: 3.4, y1: 6.2, u0: 0.3, u1: 0.8 } },
			b: {
				...baseline.b,
				y0: 3.2,
				length: 11.4,
				court: { leftFrom: 2.4, rightFrom: 4.6, rightU: 0.72, rim: 0.9 },
				windows: [
					{ y0: 4.4, y1: 6.8, z0: 0.6, z1: 2.25 },
					{ y0: 12.6, y1: 13.5, z0: 0.6, z1: 2.3 }
				]
			},
			door: { y0: 4.0, y1: 5.3, z0: 0.32, z1: 2.5 }
		},
		tones: { a: white, b: white }
	},
	{
		id: '06-th-15-r1-d',
		label: 'Thin shells (0.26 m), taller A against low B, grey card B',
		params: {
			...baseline,
			t: 0.26,
			floor: 0.24,
			a: { ...baseline.a, eave: 3.5, ridge: 7.2 },
			b: { ...baseline.b, eave: 2.5, ridge: 4.2, leftPitchDeg: 20 }
		},
		tones: { a: white, b: grey }
	},
	{
		id: '06-th-15-r2-a',
		label: 'r1-a with crisp welded plates: openings cut square to the slab, no seams',
		params: crisp,
		tones: { a: white, b: white }
	},
	{
		id: '06-th-15-r2-b',
		label: 'Crisp + reference cut layout: skylight low on A over B, tighter L-court',
		params: referenceCuts,
		tones: { a: white, b: white }
	},
	{
		id: '06-th-15-r2-c',
		label: 'Crisp + calm presentation: edgeless wide ground board and a scale figure',
		params: crisp,
		tones: { a: white, b: white },
		groundM: 400,
		figure: true
	},
	{
		id: '06-th-15-r2-d',
		label: 'Combined: reference cuts, slightly thinner 0.34 m shell, wide ground, figure',
		params: { ...referenceCuts, t: 0.34, floor: 0.28 },
		tones: { a: white, b: white },
		groundM: 400,
		figure: true
	},
	{
		id: '06-th-15-r3-a',
		label: 'r2-d + framed court: 0.45 m roof strip kept along the party-wall edge',
		params: framed,
		tones: { a: white, b: white },
		groundM: 400,
		figure: true
	},
	{
		id: '06-th-15-r3-b',
		label: 'r3-a + 0.45 m ridge strip running continuously across the opening',
		params: { ...framed, b: { ...framed.b, court: { ...framedCourt, ridgeBeam: 0.45 } } },
		tones: { a: white, b: white },
		groundM: 400,
		figure: true
	},
	{
		id: '06-th-15-r3-c',
		label: 'r3-a with one framed rectangle (both slopes from 5.2 m) and a deeper skylight',
		params: {
			...framed,
			a: { ...framed.a, skylight: { y0: 2.1, y1: 5.1, u0: 0.12, u1: 0.8 } },
			b: { ...framed.b, court: { ...framedCourt, leftFrom: 5.2, rightFrom: 5.2, rightU: 0.45 } }
		},
		tones: { a: white, b: white },
		groundM: 400,
		figure: true
	},
	{
		id: '06-th-15-r3-d',
		label: 'r3-a in uniform light-grey card on the white ground board',
		params: framed,
		tones: { a: grey, b: grey },
		groundM: 400,
		figure: true
	}
];

/** A plain standing figure, 1.8 m tall, facing the house. */
function figure(id: string): Drawable {
	const pieces = [
		box(-0.2, 0.2, -0.12, 0.12, 0, 0.85),
		box(-0.25, 0.25, -0.15, 0.15, 0.85, 1.5),
		box(-0.11, 0.11, -0.11, 0.11, 1.5, 1.8)
	].map((piece) => ({ ...piece, y0: piece.y0 - 4.6, y1: piece.y1 - 4.6 }));
	const mesh = meshOfAll(
		pieces.map((piece) => ({ ...piece, section: piece.section.map(([x, z]) => [x + 0.6, z] as const) })),
		[]
	);
	return {
		id: `${id}/figure`,
		shape: { kind: 'mesh', ...mesh },
		...readModelSurface({ family: 'card' }, 'normal', false)
	};
}

function readDrawables({ id, params, tones, groundM = 40, figure: withFigure }: Variant): Drawable[] {
	const shells = buildTwinGable(params);
	const extent = groundM;
	return [
		...(withFigure ? [figure(id)] : []),
		{
			id: `${id}/ground`,
			shape: { kind: 'box', center: [0, 7, -0.05], size: [extent, extent, 0.1], rotation: 0 },
			...readModelSurface({ family: 'board', tone: 'white' }, 'normal', false)
		},
		{
			id: `${id}/shell-a`,
			shape: { kind: 'mesh', ...meshOfAll(shells.a, shells.aPlates) },
			...readModelSurface(tones.a, 'normal')
		},
		{
			id: `${id}/shell-b`,
			shape: { kind: 'mesh', ...meshOfAll(shells.b, shells.bPlates) },
			...readModelSurface(tones.b, 'normal')
		}
	];
}

function toSpecimen(variant: Variant): StudySpecimen {
	const house = buildTwinGable(variant.params).bounds;
	const bounds = variant.figure
		? { min: [house.min[0], -4.8, 0] as const, max: house.max }
		: house;
	return {
		id: variant.id,
		title: variant.label,
		seed: 615,
		site: { lengthM: 10, widthM: 10, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 1,
		system: 'stack',
		bodies: [{ module: 'shell', x: [0, 0], y: [0, 0], levels: [0, 0] }],
		procedural: { drawables: () => readDrawables(variant), focus: bounds },
		camera: {
			bearingRad: 0.62,
			elevationRad: 0.47,
			fill: 0.9,
			zoom: 1.1,
			marginM: 1.5
		}
	};
}

/** The registered th-15 lab variants of this round. */
export const th15Specimens: readonly StudySpecimen[] = variants.map(toSpecimen);
