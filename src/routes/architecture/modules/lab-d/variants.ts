// Variant registry for /architecture/modules/lab-d?id=<variant>.
import type { LabHouse } from './kit';
import { buildTh06, th06Base, type Th06 } from './th06';
import { buildTh09, th09Base, type Th09 } from './th09';
import { buildTh16, th16Base, type Th16 } from './th16';

const v06 =
	(o: Partial<Th06> = {}) =>
	() =>
		buildTh06({ ...th06Base, ...o });
const v09 =
	(o: Partial<Th09> = {}) =>
	() =>
		buildTh09({ ...th09Base, ...o });
const v16 =
	(o: Partial<Th16> = {}) =>
	() =>
		buildTh16({ ...th16Base, ...o });

export const labVariants: Record<string, () => LabHouse> = {
	'th-06-v1a': v06({
		exo: false,
		ducts: false,
		tube: 'none',
		skybridge: false,
		domes: false,
		cluster: false,
		roofKit: false,
		pods: false,
		towers: 0
	}),
	'th-06-v1b': v06({}),
	'th-06-v1c': v06({ tube: 'straight' }),
	'th-06-v1d': v06({ bearing: 35, elevation: 34 }),
	'th-06-v1e': v06({ levels: 6, levelH: 4, glassFront: false }),
	'th-06-v1f': v06({ wild: true, towers: 1 }),

	'th-09-v1a': v09({
		skeleton: false,
		escalator: false,
		pipes: 0,
		yellow: false,
		skywalks: 0,
		slabs: false
	}),
	'th-09-v1b': v09({}),
	'th-09-v1c': v09({ bearing: 25 }),
	'th-09-v1d': v09({ spacing: 18, purpleW: 3.6 }),
	'th-09-v1e': v09({ pipes: 14, midH: 52 }),
	'th-09-v1f': v09({ wild: true }),

	'th-16-v1a': v16({
		screen: false,
		roofGrid: false,
		stair: false,
		theater: false,
		signs: false,
		flutes: false,
		awnings: false
	}),
	'th-16-v1b': v16({}),
	'th-16-v1c': v16({ bearing: 50, elevation: 28 }),
	'th-16-v1d': v16({ fillet: 1.4, boxH: 18 }),
	'th-16-v1e': v16({ explode: 2.5 }),
	'th-16-v1f': v16({ sawtooth: false, soilDepth: 13 })
};

const r2: Record<string, () => LabHouse> = {
	'th-06-v2a': v06({}),
	'th-06-v2b': v06({ bearing: 38, elevation: 33, zoom: 1.1 }),
	'th-06-v2c': v06({ levels: 6, levelH: 4.4, zoom: 1.1 }),
	'th-06-v2d': v06({ tube: 'wave', wild: true, zoom: 1.1 }),

	'th-09-v2a': v09({ bearing: 30, elevation: 36, zoom: 1.15 }),
	'th-09-v2b': v09({
		bearing: 30,
		elevation: 36,
		zoom: 1.15,
		spacing: 18,
		purpleW: 3.6,
		pipes: 12
	}),
	'th-09-v2c': v09({
		bearing: 30,
		elevation: 36,
		zoom: 1.15,
		spacing: 18,
		purpleW: 3.6,
		pipes: 12,
		stagger: 7
	}),
	'th-09-v2d': v09({
		bearing: 30,
		elevation: 36,
		zoom: 1.15,
		spacing: 18,
		purpleW: 3.6,
		pipes: 12,
		stagger: 7,
		wild: true
	}),

	'th-16-v2a': v16({ cols: 2, fillet: 1.4, bar: 0.7 }),
	'th-16-v2b': v16({ cols: 2, fillet: 1.4, bar: 0.7, boxH: 18, soilW: 16 }),
	'th-16-v2c': v16({
		cols: 2,
		fillet: 1.4,
		bar: 0.7,
		boxH: 18,
		soilW: 16,
		bearing: 35,
		elevation: 32
	}),
	'th-16-v2d': v16({ cols: 3, fillet: 1.2, bar: 0.7, boxH: 18, soilW: 16, explode: 3 })
};
Object.assign(labVariants, r2);

const p06 = { bearing: 38, elevation: 33, zoom: 1.1 } as const;
const p09 = {
	bearing: 30,
	elevation: 36,
	zoom: 1.15,
	spacing: 18,
	purpleW: 3.6,
	pipes: 12
} as const;
const p16 = { cols: 2, fillet: 1.4, bar: 0.7, boxH: 18, soilW: 16 } as const;
const r3: Record<string, () => LabHouse> = {
	'th-06-v3a': v06({ ...p06, domeAt: [-22, 24], clusterH: 0.8 }),
	'th-06-v3b': v06({ ...p06, domeAt: [-22, 24], clusterH: 0.8, levels: 6, levelH: 4.4 }),
	'th-06-v3c': v06({
		...p06,
		domeAt: [-22, 24],
		clusterH: 0.8,
		bearing: 34,
		elevation: 30,
		zoom: 1.2
	}),
	'th-06-v3d': v06({
		...p06,
		domeAt: [-22, 24],
		clusterH: 0.8,
		allLouver: true,
		towers: 2,
		tube: 'wave'
	}),

	'th-09-v3a': v09({ ...p09, zoom: 1.3 }),
	'th-09-v3b': v09({ ...p09, zoom: 1.3, midH: 52, leftH: 36, rightH: 42 }),
	'th-09-v3c': v09({ ...p09, zoom: 1.3, bearing: 24, elevation: 38 }),
	'th-09-v3d': v09({ ...p09, zoom: 1.3, midH: 52, stagger: -6 }),

	'th-16-v3a': v16({ ...p16, w: 12, d: 12, bearing: 52 }),
	'th-16-v3b': v16({ ...p16, w: 12, d: 12, bearing: 58, elevation: 32 }),
	'th-16-v3c': v16({ ...p16, w: 11, d: 13, bearing: 50, cols: 3 }),
	'th-16-v3d': v16({ ...p16, w: 12, d: 12, bearing: 52, explode: 2.5, soilDepth: 12 })
};
Object.assign(labVariants, r3);

const w06 = { ...p06, domeAt: [-22, 24], clusterH: 0.8 } as const;
const w09 = { ...p09, zoom: 1.3, midH: 52, leftH: 36, rightH: 42 } as const;
const w16 = { ...p16, w: 12, d: 12, cavity: 9, boxH: 16 } as const;
const r4: Record<string, () => LabHouse> = {
	'th-06-v4a': v06({ ...w06, zoom: 1.25 }),
	'th-06-v4b': v06({ ...w06, zoom: 1.25, bearing: 41, elevation: 31 }),
	'th-09-v4a': v09({ ...w09, mixed: true }),
	'th-09-v4b': v09({ ...w09, mixed: true, bearing: 27 }),
	'th-16-v4a': v16({ ...w16, bearing: 47 }),
	'th-16-v4b': v16({ ...w16, bearing: 48, cols: 3, d: 13 })
};
Object.assign(labVariants, r4);
labVariants['th-16-v4c'] = v16({ ...w16, bearing: 48, cols: 3, d: 13, zoom: 1.3 });

// Winners of the evolution rounds.
labVariants['th-06'] = labVariants['th-06-v4a'];
labVariants['th-09'] = labVariants['th-09-v4a'];
labVariants['th-16'] = labVariants['th-16-v4c'];
