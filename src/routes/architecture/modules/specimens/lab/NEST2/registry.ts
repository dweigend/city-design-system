import type { StudySpecimen } from '../../specimen';
import { nest2A } from './arm-a';
import { nest2B } from './arm-b';
import { nest2C } from './arm-c';
import { nest2Generated, nest2V9Th26 } from './generate';
import { nest2R2m1, nest2R2m2 } from './r2';

/** NEST2 lab specimens: core → inserted volumes → tight acrylic shell partially pierced,
 * addressed by `/architecture/modules?specimen=nest2-a` (and -b, -c). */
export const nest2Specimens: readonly StudySpecimen[] = [
	nest2A,
	nest2B,
	nest2C,
	nest2R2m1,
	nest2R2m2,
	...nest2Generated,
	nest2V9Th26
];
