import type { Box3, Face } from './insert';

/** Volume roles: the declarative pierce rule selects by face and role, never by coordinates. */
export type VolumeRole = 'box' | 'chute' | 'cantilever' | 'flank' | 'rear' | 'roof';

/** A rule choosing which core volumes pierce the shell: a volume pierces when its insert face
 * and its role are both listed and its protrusion head is at least `minHeadM` long. */
export type PierceSelection = Readonly<{
	faces: readonly Face[];
	roles: readonly VolumeRole[];
	minHeadM: number;
}>;

/** The parameters every NEST2 arm shares, so one R3 sweep can drive all of them. */
export type Nest2Params = Readonly<{
	/** Clear gap between the core bounds and the shell's inner face. */
	shellOffsetM: number;
	/** Share 0..1 of a piercing volume's head that lies outside the shell wall. */
	pierceRatio: number;
	pierceSelection: PierceSelection;
	wallThicknessM: number;
	/** Gap between a piercing volume and the cut edge of its shell opening. */
	cutClearanceM: number;
	/** Shadow gap the core carves around a volume where it emerges. */
	seamClearanceM: number;
	/** How deep each volume sits in its host behind the host face. */
	insertDepthM: number;
	/** Gap that keeps non-piercing volumes off the inner shell face. */
	insideGapM: number;
	/** Top of the tight lower band as a share of the core height. */
	waistRatio: number;
	/** Cantilever of the upper band beyond the lower band, toward −y and +x. */
	overhangM: number;
	/** Rise of the high rim tier above the low tier. */
	rimStepM: number;
	/** Share along the front wall (from −x) where the rim steps down. */
	rimStepAtRatio: number;
	/** Baseplate reach in front of the shell, past the chute foot. */
	apronFrontM: number;
	apronThicknessM: number;
	/** Plan reach of the splayed left leg beyond the left wall. */
	legReachM: number;
	/** Plan reach of the zig-zag right strut beyond the right wall. */
	strutReachM: number;
	strutZigs: number;
}>;

export const nest2Defaults: Nest2Params = {
	shellOffsetM: 0.3,
	pierceRatio: 0.6,
	pierceSelection: { faces: ['-y', '+x'], roles: ['box', 'chute', 'cantilever'], minHeadM: 0.5 },
	wallThicknessM: 0.07,
	cutClearanceM: 0.07,
	seamClearanceM: 0.06,
	insertDepthM: 0.35,
	insideGapM: 0.05,
	waistRatio: 0.51,
	overhangM: 0.55,
	rimStepM: 0.75,
	rimStepAtRatio: 0.42,
	apronFrontM: 3.9,
	apronThicknessM: 0.09,
	legReachM: 2.6,
	strutReachM: 1.3,
	strutZigs: 3
};

/** The th-12 core blocks the shell measures (x along the front, y to the rear, z up). */
export const core = {
	main: [-3.5, 3.5, -3, 3, 0, 6.4] as Box3,
	annex: [-5.2, -3.5, -2.2, 2.4, 0, 3.2] as Box3,
	bone: [-4, -3.5, -2.4, 1.6, 3.2, 6.4] as Box3,
	upperYellow: [-3.3, 1.2, -2.2, 2.9, 6.4, 7.6] as Box3
} as const;

/** Front-skin openings of the main block: [x0, x1, z0, z1]; recess depth into −y. */
export const openings = {
	door: [-1, -0.2, 0, 2.3],
	window: [-2.5, -1.9, 3.9, 4.5],
	annexDoor: [-4.8, -4.1, 0, 2.2],
	boneOpening: [-1.6, -0.6, 3.6, 5.6],
	recessM: 0.14
} as const;

/** One volume radiating out of the core: its host, insert face, role, cross-section box (the
 * extent along the face axis is ignored) and nominal head length beyond the core bounds. */
export type VolumeSpec = Readonly<{
	id: string;
	host: keyof typeof core;
	face: Face;
	role: VolumeRole;
	section: Box3;
	headM: number;
	/** Insert depth override (thin roof decks sit shallow). */
	depthM?: number;
	kind: 'block' | 'hollow' | 'chute' | 'wedge';
	color: `--${string}`;
	inner?: `--${string}`;
}>;

export const volumes: readonly VolumeSpec[] = [
	{
		id: 'cobalt-box',
		host: 'main',
		face: '-y',
		role: 'box',
		section: [0.1, 1.9, 0, 0, 4, 5.8],
		headM: 1.0,
		kind: 'hollow',
		color: '--nest-cobalt',
		inner: '--nest-cobalt-deep'
	},
	{
		id: 'sage-box',
		host: 'main',
		face: '-y',
		role: 'box',
		section: [1.9, 3.4, 0, 0, 2.3, 3.75],
		headM: 0.8,
		kind: 'hollow',
		color: '--nest-sage',
		inner: '--nest-sage-deep'
	},
	{
		id: 'chute',
		host: 'main',
		face: '-y',
		role: 'chute',
		section: [1.8, 3.1, 0, 0, 0, 1.7],
		headM: 3.3,
		kind: 'chute',
		color: '--nest-orange'
	},
	{
		id: 'lavender',
		host: 'upperYellow',
		face: '+x',
		role: 'cantilever',
		section: [0, 0, -1.8, 1.5, 6.4, 8],
		headM: 1.4,
		kind: 'block',
		color: '--nest-lavender'
	},
	{
		id: 'cobalt-accent',
		host: 'upperYellow',
		face: '+x',
		role: 'cantilever',
		section: [0, 0, 1.6, 2.6, 6.6, 8.3],
		headM: 1.6,
		kind: 'block',
		color: '--nest-pale-cobalt'
	},
	{
		id: 'sage-flank',
		host: 'main',
		face: '+x',
		role: 'flank',
		section: [0, 0, -0.8, 3, 1.8, 6.3],
		headM: 0.9,
		kind: 'block',
		color: '--nest-sage'
	},
	{
		id: 'wedge',
		host: 'main',
		face: '+x',
		role: 'flank',
		section: [0, 0, -2.6, -1.0, 0, 1.8],
		headM: 1.5,
		kind: 'wedge',
		color: '--nest-forest'
	},
	{
		id: 'rear-yellow',
		host: 'main',
		face: '+z',
		role: 'rear',
		section: [-4.6, -2.8, 0.8, 3.2, 0, 0],
		headM: 1.0,
		kind: 'block',
		color: '--nest-yellow'
	},
	{
		id: 'rear-lavender',
		host: 'main',
		face: '+z',
		role: 'rear',
		section: [-0.8, 1, 2.3, 3.5, 0, 0],
		headM: 2.1,
		kind: 'block',
		color: '--nest-lavender'
	},
	{
		id: 'deck',
		host: 'upperYellow',
		face: '+z',
		role: 'roof',
		section: [-3.8, 1.7, -3.2, 3, 0, 0],
		headM: 0.16,
		depthM: 0.04,
		kind: 'block',
		color: '--nest-mustard'
	}
];

/** Mustard deck skylights [x0, x1, y0, y1] and perforation. */
export const deckDetail = {
	skylights: [
		[-3, -1.9, 1.2, 2.3],
		[-1.5, -0.6, 1.5, 2.5],
		[-2.6, -1.5, -0.4, 0.6],
		[-1, 0.1, -1.3, -0.3]
	] as const,
	pitchM: 0.2,
	dashM: 0.07,
	marginM: 0.12
};

/** Hollow box walls; chute plate sizes. */
export const detail = { hollowWallM: 0.16, backPanelM: 0.06, chuteFloorM: 0.12, chuteSideM: 0.1, chuteSideHeightM: 0.45 };

/** Bollards on the baseplate, relative to the front wall inner face (dy < 0 is in front). */
export const bollards = [
	{ dx: -2.9, dy: -2.7, r: 0.16, top: 1.1, color: '--nest-sage' },
	{ dx: -2.3, dy: -2.5, r: 0.17, top: 1.2, color: '--nest-sage' },
	{ dx: -2.35, dy: -3.05, r: 0.2, top: 0.4, color: '--nest-lavender' }
] as const;

/** Camera: the 3/4 front-right elevated view of th-12.jpg. */
export const nest2Camera = {
	bearingRad: Math.PI / 4 - 0.12,
	elevationRad: 0.66,
	fill: 0.96,
	zoom: 1,
	marginM: 0.2
};
