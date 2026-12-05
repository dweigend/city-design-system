import type { StudySpecimen } from '../../specimen';
import { createCapsuleScaffold, type CapsuleScaffold } from './house';

const terracotta = '--model-terracotta';
const teal = '--model-teal';
const slate = '--model-slate';

const base: CapsuleScaffold = {
	seed: 10,
	bayM: 3.4,
	levelM: 3,
	towers: [
		{ x: -17, y: -3.4, nx: 3, ny: 2, levels: 7, stilts: 1 },
		{ x: -3.4, y: -2.4, nx: 2, ny: 2, levels: 6, stilts: 1 },
		{ x: 6.6, y: -3.4, nx: 3, ny: 2, levels: 8, stilts: 1 }
	],
	fill: 0.62,
	overhangM: 1.8,
	squareness: 0.35,
	capsuleHeight: 0.78,
	capsuleWidth: 0.84,
	longX: 0.7,
	accentShare: 0.4,
	solidShare: 0.08,
	accents: [terracotta, terracotta, teal, slate],
	tubes: [
		{ level: 3, from: 0, side: -1, length: 6 },
		{ level: 3, from: 0, to: 1, bayY: 0 },
		{ level: 5, from: 0, to: 1, bayY: 1 },
		{ level: 4, from: 1, to: 2, bayY: 1 },
		{ level: 5, from: 2, side: 1, length: 7, bayY: 1 }
	],
	tubeRadiusM: 0.95,
	ringStepM: 1.4,
	stair: { tower: 1, levels: 2, offsetX: 0.4 },
	walkway: { tower: 2, level: 2, lengthM: 3 },
	green: 0.5,
	memberM: 0.16
};

type Variant = Readonly<{
	round?: number;
	suffix: string;
	title: string;
	scaffold: CapsuleScaffold;
	camera: StudySpecimen['camera'];
}>;

const camera = {
	bearingRad: -Math.PI / 9,
	elevationRad: Math.PI / 14,
	fill: 0.94,
	zoom: 1.1,
	marginM: 1
};

const variants: readonly Variant[] = [
	{
		suffix: 'a',
		title: 'Capsule scaffold, three towers',
		scaffold: base,
		camera
	},
	{
		suffix: 'b',
		title: 'Dense capsule cluster, round pods',
		scaffold: {
			...base,
			seed: 21,
			bayM: 3.1,
			towers: [
				{ x: -13.5, y: -3.1, nx: 3, ny: 2, levels: 7, stilts: 1 },
				{ x: -2.4, y: -2.1, nx: 2, ny: 2, levels: 5, stilts: 1 },
				{ x: 5.6, y: -3.1, nx: 3, ny: 2, levels: 8, stilts: 1 }
			],
			fill: 0.82,
			overhangM: 2.6,
			squareness: 0.5,
			capsuleHeight: 0.84,
			accentShare: 0.55,
			solidShare: 0.14,
			green: 0.7
		},
		camera: { ...camera, bearingRad: -Math.PI / 7, elevationRad: Math.PI / 11 }
	},
	{
		suffix: 'c',
		title: 'Airy stilted towers, ringed tubes',
		scaffold: {
			...base,
			seed: 33,
			towers: [
				{ x: -18, y: -3.4, nx: 2, ny: 2, levels: 8, stilts: 2 },
				{ x: -5.6, y: -1.7, nx: 2, ny: 1, levels: 6, stilts: 2 },
				{ x: 5, y: -3.4, nx: 2, ny: 2, levels: 9, stilts: 2 }
			],
			fill: 0.5,
			overhangM: 2.2,
			squareness: 0.3,
			capsuleHeight: 0.72,
			accentShare: 0.45,
			tubes: [
				{ level: 3, from: 0, side: -1, length: 7 },
				{ level: 3, from: 0, to: 1, bayY: 1 },
				{ level: 5, from: 0, to: 1, bayY: 0 },
				{ level: 4, from: 1, to: 2, bayY: 0 },
				{ level: 6, from: 1, to: 2, bayY: 0 },
				{ level: 5, from: 2, side: 1, length: 8, bayY: 1 }
			],
			tubeRadiusM: 0.85,
			ringStepM: 1.1,
			stair: { tower: 1, levels: 3, offsetX: 0 },
			green: 0.35
		},
		camera: { ...camera, bearingRad: -Math.PI / 10, elevationRad: Math.PI / 16 }
	},
	{
		suffix: 'd',
		title: 'Broad four-tower terrace, cool accents',
		scaffold: {
			...base,
			seed: 47,
			towers: [
				{ x: -22, y: -3.4, nx: 2, ny: 2, levels: 6, stilts: 1 },
				{ x: -12, y: -3.4, nx: 3, ny: 2, levels: 8, stilts: 1 },
				{ x: 1, y: -2.4, nx: 2, ny: 2, levels: 5, stilts: 1 },
				{ x: 11, y: -3.4, nx: 3, ny: 2, levels: 7, stilts: 1 }
			],
			fill: 0.66,
			squareness: 0.4,
			longX: 0.8,
			accents: [teal, slate, slate, terracotta],
			accentShare: 0.5,
			solidShare: 0.18,
			tubes: [
				{ level: 2, from: 0, side: -1, length: 5 },
				{ level: 3, from: 0, to: 1, bayY: 0 },
				{ level: 5, from: 1, to: 2, bayY: 1 },
				{ level: 3, from: 2, to: 3, bayY: 0 },
				{ level: 5, from: 3, side: 1, length: 6, bayY: 1 }
			],
			stair: { tower: 2, levels: 2, offsetX: 0 },
			walkway: { tower: 3, level: 2, lengthM: 2 }
		},
		camera: { ...camera, bearingRad: -Math.PI / 14, elevationRad: Math.PI / 12, zoom: 1.05 }
	}
];

/** Round 2 grows from r1-a: large rounded pods of their own that leave a thin post frame. */
const pods: CapsuleScaffold = {
	...base,
	squareness: 0.55,
	capsuleHeight: 0.92,
	capsuleWidth: 0.98,
	overhangM: 2.6,
	reachMin: 0.7,
	posts: 'sparse',
	ringEvery: 3,
	windows: 'panel',
	windowShare: 0.42,
	memberM: 0.13,
	ringStepM: 1.8
};

const round2: readonly Variant[] = [
	{ round: 2, suffix: 'a', title: 'Big rounded pods on a sparse frame', scaffold: pods, camera },
	{
		round: 2,
		suffix: 'b',
		title: 'Long rail-car pods across two bays',
		scaffold: {
			...pods,
			podBays: 2,
			squareness: 0.5,
			capsuleHeight: 0.88,
			capsuleWidth: 0.9,
			windowShare: 0.5,
			overhangM: 2.2,
			reachMin: 0.6,
			ringEvery: 2,
			fill: 0.72,
			longX: 0.85
		},
		camera
	},
	{
		round: 2,
		suffix: 'c',
		title: 'Staggered pods off the grid, crowned towers',
		scaffold: {
			...pods,
			seed: 12,
			squareness: 0.6,
			capsuleHeight: 0.95,
			capsuleWidth: 1.05,
			stagger: 0.9,
			crown: 1,
			posts: 'grid',
			memberM: 0.1,
			ringEvery: 4,
			fill: 0.56,
			overhangM: 3
		},
		camera
	},
	{
		round: 2,
		suffix: 'd',
		title: 'Pod stack on bare stilts',
		scaffold: {
			...pods,
			seed: 14,
			ringEvery: 99,
			fill: 0.8,
			squareness: 0.5,
			capsuleHeight: 0.96,
			capsuleWidth: 1,
			reachMin: 0.8,
			overhangM: 2.4,
			windowShare: 0.36,
			accentShare: 0.55,
			crown: 1
		},
		camera: { ...camera, zoom: 1.2 }
	}
];

function specimen({ round = 1, suffix, title, scaffold, camera }: Variant): StudySpecimen {
	const id = `th-10-r${round}-${suffix}`;
	return {
		id,
		title,
		seed: scaffold.seed,
		site: { lengthM: 10, widthM: 10, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 1,
		system: 'stack',
		bodies: [],
		camera,
		extras: createCapsuleScaffold(id, scaffold)
	};
}

const soft = { color: '--model-glazing', finish: 'matte', preserveColor: true } as const;
const deep = { color: '--model-glazing-deep', finish: 'matte', preserveColor: true } as const;
const clear = {
	color: '--model-glazing-deep',
	finish: 'glass',
	opacity: '--alpha-glass',
	preserveColor: true
} as const;

/** Round 3 grows from r2-c: soft grey glazing, cream shells and two open clusters with a gap. */
const open: CapsuleScaffold = {
	...pods,
	seed: 12,
	squareness: 0.6,
	capsuleHeight: 0.95,
	capsuleWidth: 1.05,
	stagger: 0.9,
	crown: 1,
	posts: 'grid',
	memberM: 0.1,
	ringEvery: 4,
	fill: 0.56,
	overhangM: 3,
	shell: '--model-cream',
	glazing: soft,
	accentShare: 0.5,
	towers: [
		{ x: -20, y: -3.4, nx: 3, ny: 2, levels: 7, stilts: 1 },
		{ x: 6, y: -3.4, nx: 3, ny: 2, levels: 8, stilts: 1 }
	],
	tubes: [
		{ level: 3, from: 0, side: -1, length: 6 },
		{ level: 3, from: 0, to: 1, bayY: 0 },
		{ level: 5, from: 0, to: 1, bayY: 1 },
		{ level: 5, from: 1, side: 1, length: 7, bayY: 1 }
	],
	stair: { tower: 1, levels: 2, offsetX: -6.5 },
	walkway: { tower: 1, level: 2, lengthM: 3 }
};

const round3: readonly Variant[] = [
	{ round: 3, suffix: 'a', title: 'Two open clusters, soft grey glazing', scaffold: open, camera },
	{
		round: 3,
		suffix: 'b',
		title: 'Two clusters and a low stepping connector',
		scaffold: {
			...open,
			glazing: deep,
			towers: [
				{ x: -21, y: -3.4, nx: 3, ny: 2, levels: 7, stilts: 1 },
				{ x: -3.4, y: -1.7, nx: 2, ny: 1, levels: 4, stilts: 1 },
				{ x: 7, y: -3.4, nx: 3, ny: 2, levels: 8, stilts: 1 }
			],
			tubes: [
				{ level: 3, from: 0, side: -1, length: 6 },
				{ level: 3, from: 0, to: 1, bayY: 0 },
				{ level: 5, from: 0, to: 2, bayY: 1 },
				{ level: 2, from: 1, to: 2, bayY: 0 },
				{ level: 5, from: 2, side: 1, length: 7, bayY: 1 }
			],
			stair: { tower: 1, levels: 2, offsetX: 0 },
			walkway: { tower: 2, level: 2, lengthM: 3 }
		},
		camera
	},
	{
		round: 3,
		suffix: 'c',
		title: 'Stepped twin clusters, clear glazing, more colour ends',
		scaffold: {
			...open,
			seed: 31,
			glazing: clear,
			accentShare: 0.65,
			towers: [
				{ x: -24, y: -3.4, nx: 2, ny: 2, levels: 6, stilts: 1 },
				{ x: -17.2, y: -3.4, nx: 2, ny: 2, levels: 8, stilts: 1 },
				{ x: 4, y: -3.4, nx: 2, ny: 2, levels: 9, stilts: 1 },
				{ x: 10.8, y: -3.4, nx: 2, ny: 2, levels: 6, stilts: 1 }
			],
			tubes: [
				{ level: 2, from: 0, side: -1, length: 5 },
				{ level: 3, from: 1, to: 2, bayY: 0 },
				{ level: 6, from: 1, to: 2, bayY: 1 },
				{ level: 4, from: 3, side: 1, length: 6, bayY: 1 }
			],
			stair: { tower: 2, levels: 2, offsetX: -6.5 },
			walkway: { tower: 3, level: 2, lengthM: 2 }
		},
		camera
	},
	{
		round: 3,
		suffix: 'd',
		title: 'Airy clusters, few pods, three tubes across the gap',
		scaffold: {
			...open,
			seed: 44,
			fill: 0.46,
			windowShare: 0.34,
			towers: [
				{ x: -21, y: -3.4, nx: 3, ny: 2, levels: 7, stilts: 1 },
				{ x: 7, y: -3.4, nx: 3, ny: 2, levels: 8, stilts: 1 }
			],
			tubes: [
				{ level: 3, from: 0, side: -1, length: 6 },
				{ level: 2, from: 0, to: 1, bayY: 0 },
				{ level: 4, from: 0, to: 1, bayY: 1 },
				{ level: 6, from: 0, to: 1, bayY: 0 },
				{ level: 5, from: 1, side: 1, length: 7, bayY: 1 }
			]
		},
		camera
	}
];

/** Lab rounds 1 to 3 of th-10: capsule pods in open scaffold towers joined by glass tubes. */
export const th10LabSpecimens: readonly StudySpecimen[] = [...variants, ...round2, ...round3].map(
	specimen
);
