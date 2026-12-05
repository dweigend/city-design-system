import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { th12, type Box } from './th12-config';
import { buildTh12CoreDrawables } from './th12-parts';
import { createNestCore, readDrawablesBounds, unionBounds, type NestCore } from './types';

export { buildTh12CoreDrawables };

const volume = (id: string, [min, max]: Box, role?: string) => ({
	id,
	box: { min, max },
	...(role && { role })
});

/** The th-12 core as shells read it: its blocks, boxes and chute, without the apron details. */
export const th12NestCore: NestCore = createNestCore('th-12', [
	volume('main', [[th12.main[0][0], th12.frontSkin.y[0], 0], th12.main[1]], 'main'),
	volume('annex', th12.annex, 'annex'),
	volume('bone', th12.bone, 'annex'),
	volume('upper-yellow', th12.upperYellow, 'upper'),
	volume('rear-yellow', th12.rearYellow, 'upper'),
	volume('rear-lavender', th12.rearLavender, 'upper'),
	volume(
		'deck',
		[
			[th12.deck.rect[0], th12.deck.rect[2], th12.deck.z[0]],
			[th12.deck.rect[1], th12.deck.rect[3], th12.deck.z[1]]
		],
		'roof'
	),
	volume('lavender', th12.lavender, 'upper'),
	volume('cobalt-accent', th12.cobaltAccent, 'upper'),
	volume('sage-flank', th12.sageFlank, 'flank'),
	volume(
		'wedge',
		[
			[th12.wedge.run[0], th12.wedge.y, 0],
			[th12.wedge.run[1], th12.wedge.y + th12.wedge.depthM, th12.wedge.heightM]
		],
		'flank'
	),
	volume('blue-box', th12.blueBox, 'box'),
	volume('sage-box', th12.sageBox, 'box'),
	volume(
		'chute',
		[
			[th12.chute.x[0], th12.chute.foot[0], 0],
			[th12.chute.x[1], th12.chute.top[0], th12.chute.top[1] + th12.chute.sideHeightM]
		],
		'chute'
	),
	volume(
		'post',
		[
			[th12.post.at[0] - th12.post.radiusM, th12.post.at[1] - th12.post.radiusM, 0],
			[th12.post.at[0] + th12.post.radiusM, th12.post.at[1] + th12.post.radiusM, th12.post.topZ]
		],
		'post'
	)
]);

const pad = th12.focusPadM;
const { min: coreMin, max: coreMax } = th12NestCore.bounds;

/** The core with room for a shell; the default camera focus of every th-12 NEST specimen. */
export const th12FocusBounds: Bounds3 = {
	min: [coreMin[0] - pad, coreMin[1] - pad, coreMin[2]],
	max: [coreMax[0] + pad, coreMax[1] + pad, coreMax[2] + pad]
};

/** The 3/4 view of th-12.jpg: from front-right and above, the long salmon front with its blue
 * and sage boxes turned left, the flank turned right, the perforated deck seen from above. */
export const th12Camera: StudySpecimen['camera'] = {
	bearingRad: Math.PI / 4 - 0.12,
	elevationRad: 0.62,
	fill: 0.9,
	zoom: 1,
	marginM: 0.5
};

/** A th-12 NEST specimen: the coloured core inside the shell `buildShell` makes around it.
 * The base massing of the carrier pipeline is hidden; core and shell are built once. */
export function createTh12NestSpecimen(
	id: string,
	title: string,
	buildShell: (core: NestCore) => readonly Drawable[]
): StudySpecimen {
	let built: { drawables: readonly Drawable[]; focus: Bounds3 } | undefined;
	const read = () => {
		if (built) return built;
		const shell = buildShell(th12NestCore);
		const focus = unionBounds([th12FocusBounds, readDrawablesBounds(shell)]) ?? th12FocusBounds;
		built = { drawables: [...buildTh12CoreDrawables(), ...shell], focus };
		return built;
	};
	return {
		id,
		title,
		seed: 12,
		site: { lengthM: 20, widthM: 20, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 3,
		system: 'stack',
		bodies: [{ module: 'carrier', x: [-1, 0], y: [-1, 0], levels: [0, 1] }],
		camera: th12Camera,
		hideBaseMassing: true,
		extraDrawables: () => read().drawables,
		extraFocusBounds: () => read().focus
	};
}
