import type { StudySpecimen } from '../../specimen';
import { createTh12NestSpecimen } from './core-th12';
import { m1Params, m1Shell } from './m1';
import { m1aParams, steppedPolygonShellRule } from './m1a';
import { cantedOverhangShellRule, m1bParams } from './m1b';
import { m2Params, m2Shell } from './m2';
import { m3Params, m3Shell } from './m3';
import { nestTransferTh26 } from './transfer-th26';
import { nest } from './types';

/** NEST lab specimens: the th-12 core inside each arm's shell, addressed by
 * `/architecture/modules?specimen=nest-m1` (and m1-a, m1-b, m2, m3), plus the th-26 transfer test `nest-transfer-th-26`. */
export const nestSpecimens: readonly StudySpecimen[] = [
	createTh12NestSpecimen('nest-m1', 'NEST M1: house in house', (core) =>
		nest(core, m1Shell, m1Params)
	),
	createTh12NestSpecimen('nest-m1-a', 'NEST M1-a: stepped rim', (core) =>
		nest(core, steppedPolygonShellRule, m1aParams)
	),
	createTh12NestSpecimen('nest-m1-b', 'NEST M1-b: canted overhang', (core) =>
		nest(core, cantedOverhangShellRule, m1bParams)
	),
	createTh12NestSpecimen('nest-m2', 'NEST M2: house in house', (core) =>
		nest(core, m2Shell, m2Params)
	),
	createTh12NestSpecimen('nest-m3', 'NEST M3: house in house', (core) =>
		nest(core, m3Shell, m3Params)
	),
	nestTransferTh26
];
