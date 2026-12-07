// Variant registry for /architecture/modules/lab-i?id=<variant>.
import type { LabHouse } from './kit';
import { buildTh04, th04Base, type Th04 } from './th04';
import { buildTh12, th12Base, type Th12 } from './th12';
import { buildTh27, th27Base, type Th27 } from './th27';

const v12 =
	(o: Partial<Th12> = {}) =>
	() =>
		buildTh12({ ...th12Base, ...o });
const v04 =
	(o: Partial<Th04> = {}) =>
	() =>
		buildTh04({ ...th04Base, ...o });
const v27 =
	(o: Partial<Th27> = {}) =>
	() =>
		buildTh27({ ...th27Base, ...o });

export const labVariants: Record<string, () => LabHouse> = {
	'th-12-v1a': v12({ shell: false, deck: false, extras: false, piercers: false, chute: false }),
	'th-12-v1b': v12({}),
	'th-12-v1c': v12({ bearing: 30 }),
	'th-12-v1d': v12({ bearing: 60, elevation: 40 }),
	'th-12-v1e': v12({ gap: 1.6, alpha: '--alpha-clear' }),
	'th-12-v1f': v12({ wild: true }),

	'th-04-v1a': v04({ glass: false, arch: false, stair: false }),
	'th-04-v1b': v04({}),
	'th-04-v1c': v04({ bearing: 30 }),
	'th-04-v1d': v04({ bearing: 60 }),
	'th-04-v1e': v04({ towerH: 8.4, pitch: 4 }),
	'th-04-v1f': v04({ wild: true }),

	'th-27-v1a': v27({ window: false, door: false, terrazzo: false, screen: false, n: 6 }),
	'th-27-v1b': v27({}),
	'th-27-v1c': v27({ bearing: 30 }),
	'th-27-v1d': v27({ bearing: 60 }),
	'th-27-v1e': v27({ dir: [1, 0.3, -0.8] }),
	'th-27-v1f': v27({ wild: true })
};

const pastel = ['#5a8fea', '#7a8ae6', '#b08ad8', '#ee95c4', '#f6a49a', '#f7ae8a'];
const r2: Record<string, () => LabHouse> = {
	'th-27-v2a': v27({}),
	'th-27-v2b': v27({ dir: [1, 0.35, -0.6], faceSoft: 1 }),
	'th-27-v2c': v27({ dir: [1, 0.35, -0.6], stops: pastel }),
	'th-27-v2d': v27({ dir: [1, 0.35, -0.6], wild: true }),
	'th-12-v2a': v12({}),
	'th-12-v2b': v12({ gap: 1.6, alpha: '--alpha-clear' }),
	'th-12-v2c': v12({ elevation: 40, fascia: 6 }),
	'th-12-v2d': v12({ wild: true }),
	'th-04-v2a': v04({}),
	'th-04-v2b': v04({ pitch: 4, elevation: 35 }),
	'th-04-v2c': v04({ ribStep: 0.32, houseZ: 3.8 }),
	'th-04-v2d': v04({ wild: true })
};
Object.assign(labVariants, r2);

const r3: Record<string, () => LabHouse> = {
	'th-27-v3a': v27({ faceSoft: 0.5, bearing: -35 }),
	'th-27-v3b': v27({ stops: pastel, dir: [1, 0.35, -0.6], bearing: -35, winS: 1.15 }),
	'th-27-v3c': v27({ faceSoft: 0.5, bearing: -30, screenX: 3.4, screenH: 5.4, winS: 1.15 }),
	'th-27-v3d': v27({ faceSoft: 0.5, bearing: -35, wild: true }),
	'th-12-v3a': v12({ elevation: 40, fascia: 6, t: 0.45, edgeW: 2 }),
	'th-12-v3b': v12({ elevation: 42, fascia: 6, folds: false, gap: 1.4 }),
	'th-12-v3c': v12({ alpha: '--alpha-clear', t: 0.45, edgeW: 2 }),
	'th-12-v3d': v12({ elevation: 40, wild: true, t: 0.45 }),
	'th-04-v3a': v04({ pitch: 4, elevation: 35 }),
	'th-04-v3b': v04({ pitch: 4, elevation: 35, archX: 2.0, archS: 1.15 }),
	'th-04-v3c': v04({ bearing: -38 }),
	'th-04-v3d': v04({ pitch: 4, elevation: 35, wild: true })
};
Object.assign(labVariants, r3);

const s27 = {
	faceSoft: 0.5,
	screenX: 3.6,
	screenR: 1.6,
	screenGap: 0.7,
	screenH: 5.2,
	winS: 1.1
} as const;
const a12 = { elevation: 40, fascia: 6, t: 0.45, edgeW: 2, zoom: 1.15 } as const;
const b04 = { pitch: 4, elevation: 35, archX: 2.0, archS: 1.15, zoom: 1.15 } as const;
const r4: Record<string, () => LabHouse> = {
	'th-27-v4a': v27({ ...s27 }),
	'th-27-v4b': v27({ ...s27, stops: pastel, dir: [1, 0.35, -0.6] }),
	'th-27-v4c': v27({ ...s27, elevation: 29 }),
	'th-27-v4d': v27({ ...s27, elevation: 29, zoom: 1.1, dir: [1, 0.25, -0.55] }),
	'th-12-v4a': v12({ ...a12 }),
	'th-12-v4b': v12({ ...a12, alpha: '--alpha-clear' }),
	'th-04-v4a': v04({ ...b04 }),
	'th-04-v4b': v04({ ...b04, rearX: 2.4, rearY: 0.6 })
};
Object.assign(labVariants, r4);

// Winners of the evolution rounds.
labVariants['th-12'] = labVariants['th-12-v4a'];
labVariants['th-04'] = labVariants['th-04-v4b'];
labVariants['th-27'] = labVariants['th-27-v4d'];
