import type { StudySpecimen } from '../../specimen';

const modules = import.meta.glob<{ specimens?: readonly StudySpecimen[] }>('./variants/*.ts', {
	eager: true
});

/** Lab variants of test house th-15, collected from every `./variants/*.ts` module. */
export const th15LabSpecimens: readonly StudySpecimen[] = Object.keys(modules)
	.sort()
	.flatMap((path) => modules[path].specimens ?? []);
