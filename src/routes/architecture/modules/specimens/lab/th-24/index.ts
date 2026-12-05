/** Lab th-24: Round 1 broke the house into three signature segments, each a specimen of its
 * own; Round 2 assembles `buildSpindle`, `buildDocking` (stub off) and `buildWrapStair` with
 * `mergeParts` into the whole house `th-24`. */
import type { StudySpecimen } from '../../specimen';
import { buildDocking } from './docking';
import { block, mergeParts, th24Grid, th24Tones, tree, type Th24Part } from './kit';
import { buildSpindle } from './spindle';
import { buildStair, buildWrapStair } from './stair';

export { buildDocking, type DockingOptions } from './docking';
export { mergeParts, th24Grid, th24Tones, tree, type Th24Anchor, type Th24Part } from './kit';
export { buildSpindle, type SpindleOptions } from './spindle';
export { buildStair, buildWrapStair, switchback, type StairOptions, type WrapStairOptions } from './stair';

type Frame = Readonly<{ id: string; title: string; sizeM: number; storeys: number; zoom?: number; focus?: StudySpecimen['camera']['focus'] }>;

const camera = {
	bearingRad: -Math.PI / 4,
	elevationRad: Math.PI / 6,
	fill: 0.92,
	zoom: 1.15,
	marginM: 1.5
} as const;

/** One specimen from a merged part on a square site of `sizeM` meters. */
export function createTh24Specimen({ id, title, sizeM, storeys, zoom, focus }: Frame, part: Th24Part): StudySpecimen {
	return {
		id,
		title,
		seed: 24,
		site: { lengthM: sizeM, widthM: sizeM, cellSizeM: th24Grid.cellSizeM },
		lattice: 'box',
		levelHeightM: th24Grid.levelHeightM,
		storeys,
		system: 'stack',
		bodies: part.bodies,
		tones: part.tones,
		pieces: part.pieces,
		...(part.stair && { stair: part.stair }),
		camera: { ...camera, ...(zoom !== undefined && { zoom }), ...(focus && { focus }) }
	};
}

const anchor = { at: [0, 0], base: 0 } as const;

const storeys = 12;

/** Model trees in clusters on the base plate: three on the left corner, two at the front, two
 * on the right (reference: scale trees). */
const trees = [
	tree('tree/l0', -10.4, 9, 1),
	tree('tree/l1', -10.6, 13.4, 1.1),
	tree('tree/l2', -6.6, 14.6, 0.9),
	tree('tree/f0', -9.6, -9.4, 1),
	tree('tree/f1', -6.6, -10.8, 0.85),
	tree('tree/r0', 14.6, -8.4, 1.05),
	tree('tree/r1', 14.8, -3.6, 0.9)
].flat();

/** Round 3, the whole house: a 5 m spindle of twelve 3 m storeys (7.2 : 1) on an ivory square
 * base plate with model trees, every mass docked on the side the reference shows it, the stair
 * wrapped tight around the core's front-right face, all in the reference's muted palette. */
const assembly = createTh24Specimen(
	{ id: 'th-24', title: 'th-24 · spindle with docked masses', sizeM: 40, storeys, zoom: 1, focus: { min: [-12.5, -12.5, -1], max: [17.5, 17.5, 30] } },
	mergeParts(
		{ bodies: [], pieces: [block('base-plate', [-12, -12, 17, 17], -0.6, 0, th24Tones.base), ...trees], tones: {} },
		buildSpindle({ ...anchor, storeys, shaftStoreys: [2, 9] }),
		buildDocking({ ...anchor, stub: false }),
		buildWrapStair({ ...anchor, roof: storeys })
	)
);

/** The assembled house and the three Round 1 segments, each standing alone. */
export const th24Specimens: readonly StudySpecimen[] = [
	assembly,
	createTh24Specimen(
		{ id: 'th-24-seg1', title: 'th-24 · spindle with core', sizeM: 40, storeys: 18, zoom: 0.9 },
		buildSpindle(anchor)
	),
	createTh24Specimen(
		{ id: 'th-24-seg2', title: 'th-24 · docked slabs and cantilevered boxes', sizeM: 40, storeys: 10 },
		buildDocking(anchor)
	),
	createTh24Specimen(
		{ id: 'th-24-seg3', title: 'th-24 · external stair and walkways', sizeM: 30, storeys: 8 },
		buildStair({ ...anchor, at: [0, -2] })
	)
];
