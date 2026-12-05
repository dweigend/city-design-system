// Variant registry for /architecture/modules/lab-b?id=<variant>.
import type { LabHouse } from './kit';
import { buildTh03, th03Base, type Th03 } from './th03';
import { buildTh23, th23Base, type Th23 } from './th23';
import { buildTh24, th24Base, type Th24 } from './th24';

const v03 =
	(o: Partial<Th03> = {}) =>
	() =>
		buildTh03({ ...th03Base, ...o });
const v24 =
	(o: Partial<Th24> = {}) =>
	() =>
		buildTh24({ ...th24Base, ...o });
const v23 =
	(o: Partial<Th23> = {}) =>
	() =>
		buildTh23({ ...th23Base, ...o });

export const labVariants: Record<string, () => LabHouse> = {
	'th-03-v1a': v03({ cross: false, frames: false, tubes: false, hedges: false, backCabin: false }),
	'th-03-v1b': v03({}),
	'th-03-v1c': v03({ bearing: -12 }),
	'th-03-v1d': v03({ drumR: 6, pier: 5, rampW: 3.2 }),
	'th-03-v1e': v03({ elevation: 32, bearing: 20 }),
	'th-03-v1f': v03({ tallCore: 19, pier: 3 }),

	'th-24-v1a': v24({ wedge: false, stair: false, glassShaft: false, walls: false, trees: false }),
	'th-24-v1b': v24({}),
	'th-24-v1c': v24({ bearing: 35, elevation: 28 }),
	'th-24-v1d': v24({ yellowReach: 9, plates: 4 }),
	'th-24-v1e': v24({ coreH: 46 }),
	'th-24-v1f': v24({ bearing: 55, elevation: 34 }),

	'th-23-v1a': v23({ stairs: false, yellowBlock: false, voidCube: false, walls: false }),
	'th-23-v1b': v23({}),
	'th-23-v1c': v23({ steps: 5, slab: 12 }),
	'th-23-v1d': v23({ bearing: 35 }),
	'th-23-v1e': v23({ coreH: 42, elevation: 34 }),
	'th-23-v1f': v23({ yellowBlock: false })
};

const r2: Record<string, () => LabHouse> = {
	'th-03-v2a': v03({ drumR: 6, pier: 5, orangeW: 3.6, cobaltW: 2.8 }),
	'th-03-v2b': v03({ bearing: -12, drumR: 6, orangeW: 3.6, cobaltW: 2.8 }),
	'th-03-v2c': v03({ bearing: 0, drumR: 6, pier: 5, orangeW: 4.2, cobaltW: 3 }),
	'th-03-v2d': v03({ wild: true, tallCore: 18, drumR: 6, pier: 5, orangeW: 3.6, cobaltW: 2.8 }),

	'th-24-v2a': v24({}),
	'th-24-v2b': v24({ yellowReach: 9, plates: 4, upperW: 8 }),
	'th-24-v2c': v24({ yellowReach: 9, plates: 4, upperW: 8, elevation: 34, bearing: 40 }),
	'th-24-v2d': v24({ twin: true, plates: 5, yellowReach: 9, upperW: 8 }),

	'th-23-v2a': v23({ coreW: 4.5 }),
	'th-23-v2b': v23({ coreW: 4.5, steps: 5, slab: 12, voidS: 6 }),
	'th-23-v2c': v23({ coreW: 4.5, steps: 5, slab: 12, voidS: 6, bearing: 40, elevation: 32 }),
	'th-23-v2d': v23({ split: true, coreW: 4, steps: 5, slab: 12, voidS: 6 })
};
Object.assign(labVariants, r2);

const t03 = { bearing: 0, drumR: 6, pier: 5, orangeW: 4.2, cobaltW: 3 } as const;
const t24 = { yellowReach: 9, plates: 4, upperW: 8, zoom: 1.1 } as const;
const t23 = { coreW: 4.5, steps: 5, slab: 12, voidS: 6 } as const;
const r3: Record<string, () => LabHouse> = {
	'th-03-v3a': v03({ ...t03, open: true }),
	'th-03-v3b': v03({ ...t03, open: true, pier: 6, elevation: 20 }),
	'th-03-v3c': v03({ drumR: 6, pier: 5, orangeW: 3.8, cobaltW: 2.8, open: true, bearing: 8 }),
	'th-03-v3d': v03({ ...t03, wild: true, open: true, pier: 6, tallCore: 20 }),

	'th-24-v3a': v24({ ...t24, maze: true }),
	'th-24-v3b': v24({ ...t24, maze: true, twin: true, plates: 5 }),
	'th-24-v3c': v24({ ...t24, maze: true, elevation: 26, coreH: 44 }),
	'th-24-v3d': v24({ ...t24, maze: true, spiral: true }),

	'th-23-v3a': v23({ ...t23, room: 1.3 }),
	'th-23-v3b': v23({ ...t23, room: 1.3, hole: true, slab: 14 }),
	'th-23-v3c': v23({ ...t23, room: 1.3, hole: true, slab: 14, split: true }),
	'th-23-v3d': v23({ ...t23, room: 1.3, ring: true, hole: true })
};
Object.assign(labVariants, r3);

labVariants['th-23-v4a'] = v23({ ...t23, room: 1.3, ring: true, slab: 14 });
labVariants['th-23-v4b'] = v23({ ...t23, room: 1.3, ring: true, slab: 14, steps: 6, coreH: 40 });

// Winners of the evolution rounds.
labVariants['th-03'] = labVariants['th-03-v3b'];
labVariants['th-24'] = labVariants['th-24-v3a'];
labVariants['th-23'] = labVariants['th-23-v4b'];
