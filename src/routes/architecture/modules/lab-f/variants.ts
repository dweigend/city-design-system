// Variant registry for /architecture/modules/lab-f?id=<variant>.
import type { LabHouse } from './kit';
import { buildTh18, th18Base, type Th18 } from './th18';
import { buildTh19, th19Base, type Th19 } from './th19';
import { buildTh22, th22Base, type Th22 } from './th22';

const v22 =
	(o: Partial<Th22> = {}) =>
	() =>
		buildTh22({ ...th22Base, ...o });
const v19 =
	(o: Partial<Th19> = {}) =>
	() =>
		buildTh19({ ...th19Base, ...o });
const v18 =
	(o: Partial<Th18> = {}) =>
	() =>
		buildTh18({ ...th18Base, ...o });

export const labVariants: Record<string, () => LabHouse> = {
	'th-22-v1a': v22({
		joints: false,
		stair: false,
		bridge: false,
		chimneys: false,
		cubicles: false,
		minis: false,
		topDeck: false
	}),
	'th-22-v1b': v22({}),
	'th-22-v1c': v22({ elevation: 35, cell: 0.5 }),
	'th-22-v1d': v22({ towerH: 20, backH: 13, rightH: 12 }),
	'th-22-v1e': v22({ bearing: 40, shaft: 5 }),
	'th-22-v1f': v22({ wild: true }),

	'th-19-v1a': v19({
		arches: false,
		blueFaces: false,
		grid: false,
		balcony: false,
		roof: false,
		cube: false,
		stair: false,
		sideBox: false,
		passage: false
	}),
	'th-19-v1b': v19({}),
	'th-19-v1c': v19({ elevation: 34, archW: 2.6 }),
	'th-19-v1d': v19({ slabH: 24, rightH: 18 }),
	'th-19-v1e': v19({ bearing: 40, ink: 2 }),
	'th-19-v1f': v19({ wild: true }),

	'th-18-v1a': v18({
		stair: false,
		tank: false,
		portholes: false,
		windows: false,
		pipes: false,
		strut: false,
		terrace: false,
		pergola: false,
		trough: false,
		crowSteps: false
	}),
	'th-18-v1b': v18({}),
	'th-18-v1c': v18({ bearing: 52, elevation: 30 }),
	'th-18-v1d': v18({ towerH: 15, hallH: 8.5, gableH: 3.4 }),
	'th-18-v1e': v18({ stripes: 17, corkOver: 3 }),
	'th-18-v1f': v18({ wild: true })
};

const r2: Record<string, () => LabHouse> = {
	'th-22-v2a': v22({ zoom: 1.35, rail: 0.2, deep: true }),
	'th-22-v2b': v22({ zoom: 1.35, rail: 0.2, deep: true, towerH: 20, backH: 13, rightH: 12 }),
	'th-22-v2c': v22({
		zoom: 1.35,
		rail: 0.2,
		deep: true,
		towerH: 20,
		backH: 13,
		rightH: 12,
		bearing: 42,
		elevation: 35
	}),
	'th-22-v2d': v22({ zoom: 1.25, rail: 0.2, deep: true, wild: true }),

	'th-19-v2a': v19({ zoom: 1.35, flat: true, ink: 1.8 }),
	'th-19-v2b': v19({ zoom: 1.35, flat: true, ink: 1.8, elevation: 34, archW: 2.6, hatch: 0.6 }),
	'th-19-v2c': v19({ zoom: 1.35, flat: true, ink: 1.8, bearing: 42, archW: 2.6 }),
	'th-19-v2d': v19({ zoom: 1.3, flat: true, ink: 1.8, wild: true }),

	'th-18-v2a': v18({ zoom: 1.4, steps: 8 }),
	'th-18-v2b': v18({ zoom: 1.4, steps: 8, grain: 0.08, towerH: 15, hallH: 8.5, gableH: 3.4 }),
	'th-18-v2c': v18({ zoom: 1.4, steps: 8, grain: 0.08, bearing: 55, stripes: 17 }),
	'th-18-v2d': v18({ zoom: 1.35, steps: 8, grain: 0.08, wild: true })
};
Object.assign(labVariants, r2);

const p22 = { zoom: 1.35, rail: 0.2, deep: true, towerH: 20, backH: 13, rightH: 12 } as const;
const p19 = { zoom: 1.35, flat: true, ink: 2.2 } as const;
const p18 = { zoom: 1.4, steps: 8, grain: 0.08 } as const;
const r3: Record<string, () => LabHouse> = {
	'th-22-v3a': v22({ ...p22, rail: 0.24 }),
	'th-22-v3b': v22({ ...p22, rail: 0.24, drop: 4, zoom: 1.3 }),
	'th-22-v3c': v22({ ...p22, rail: 0.24, shaft: 5, ledgeH: 7.5 }),
	'th-22-v3d': v22({ ...p22, rail: 0.24, wild: true, towerH: 18, zoom: 1.2 }),

	'th-19-v3a': v19({ ...p19, recess: -2.5 }),
	'th-19-v3b': v19({ ...p19, recess: -2.5, archW: 2.6, elevation: 34 }),
	'th-19-v3c': v19({ ...p19, recess: -3, archW: 2.6, slabH: 24, rightH: 18 }),
	'th-19-v3d': v19({ ...p19, recess: -2.5, wild: true, zoom: 1.3 }),

	'th-18-v3a': v18({ ...p18, caps: true, steps: 6, strutFront: true, troughX: 0 }),
	'th-18-v3b': v18({
		...p18,
		caps: true,
		steps: 6,
		strutFront: true,
		troughX: 0,
		towerH: 15,
		hallH: 8.5,
		gableH: 3.4
	}),
	'th-18-v3c': v18({
		...p18,
		caps: true,
		steps: 6,
		strutFront: true,
		troughX: 0,
		bearing: 55,
		stripes: 17
	}),
	'th-18-v3d': v18({ ...p18, caps: true, steps: 6, strutFront: true, troughX: 0, wild: true })
};
Object.assign(labVariants, r3);

const r4: Record<string, () => LabHouse> = {
	'th-22-v4a': v22({ ...p22, rail: 0.26, drop: 5, zoom: 1.3, elevation: 34 }),
	'th-22-v4b': v22({ ...p22, rail: 0.26, drop: 5, zoom: 1.3, elevation: 34, shaft: 5 }),
	'th-19-v4a': v19({
		...p19,
		recess: -2.5,
		archW: 2.6,
		slabH: 24,
		rightH: 18,
		elevation: 32,
		zoom: 1.2
	}),
	'th-19-v4b': v19({
		...p19,
		recess: -2.5,
		archW: 2.6,
		slabH: 24,
		rightH: 18,
		elevation: 32,
		bearing: 42
	}),
	'th-18-v4a': v18({
		...p18,
		caps: true,
		steps: 6,
		strutFront: true,
		troughX: 0,
		towerH: 15,
		hallH: 8.5,
		gableH: 3.4,
		stripes: 15
	}),
	'th-18-v4b': v18({
		...p18,
		caps: true,
		steps: 6,
		strutFront: true,
		troughX: 0,
		towerH: 15,
		hallH: 8.5,
		gableH: 3.4,
		stripes: 15,
		bearing: 55
	})
};
Object.assign(labVariants, r4);

// Winners of the evolution rounds.
labVariants['th-22'] = labVariants['th-22-v4a'];
labVariants['th-19'] = labVariants['th-19-v4a'];
labVariants['th-18'] = labVariants['th-18-v4a'];
