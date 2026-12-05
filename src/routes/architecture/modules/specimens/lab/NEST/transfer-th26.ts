import type { ModuleBody } from '../../../../../../lib/domain/module-body';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { th26 } from '../../th-26';
import { cantedOverhangShellRule, m1bParams } from './m1b';
import { nest, readDrawablesBounds, readNestCoreFromBodies } from './types';

const shells = new WeakMap<readonly ModuleBody[], readonly Drawable[]>();

/** The winning M1-b shell around th-26's seated bodies, built once per body list. */
function readTransferShell(bodies: readonly ModuleBody[]): readonly Drawable[] {
	const known = shells.get(bodies);
	if (known) return known;
	const shell = nest(readNestCoreFromBodies('th-26', bodies), cantedOverhangShellRule, m1bParams);
	shells.set(bodies, shell);
	return shell;
}

/** NEST transfer test: the real th-26 (massing, colours, external stair) nested in the M1-b
 * shell rule with its parameters unchanged. The camera keeps th-26's bearing and elevation
 * and frames the whole shell. */
export const nestTransferTh26: StudySpecimen = {
	...th26,
	id: 'nest-transfer-th-26',
	title: 'NEST transfer: th-26 in M1-b',
	camera: { ...th26.camera, fill: 0.9, zoom: 1 },
	extraDrawables: ({ bodies }) => readTransferShell(bodies),
	extraFocusBounds: ({ bodies }) => readDrawablesBounds(readTransferShell(bodies))
};
