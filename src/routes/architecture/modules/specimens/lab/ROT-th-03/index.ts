import { Builder, type LabScene } from '../../../lab/kit';
import { m1Variants } from './mechanism-1';
import { m2Variants } from './mechanism-2';
import { m3Variants } from './mechanism-3';
import { m4Variants } from './mechanism-4';
import { ROT_DIMS, ROT_LOOK, drum, makeScene, rbox } from './shared';

function smoke(): LabScene {
	const b = new Builder();
	const { D1, K, K2, D2 } = ROT_DIMS.centres;
	drum(b, ...D1, 1.5, 0, 3, ROT_LOOK.cobalt);
	rbox(b, ...K, 0, 4, 2.4, 2.4, 0, ROT_LOOK.orange);
	rbox(b, ...K2, 0, 6, 2.4, 2.4, 0, ROT_LOOK.teal);
	drum(b, ...D2, 1.5, 0, 3, ROT_LOOK.timber);
	return makeScene('ROT-th-03-smoke', 'ROT · D1 cobalt / K orange / K2 teal / D2 timber', b);
}

export const rotTh03Variants: Record<string, () => LabScene> = {
	...m1Variants,
	...m2Variants,
	...m3Variants,
	...m4Variants,
	smoke
};

export function rotTh03(build: () => LabScene = smoke, id = 'ROT-th-03'): LabScene {
	return { ...build(), id };
}
