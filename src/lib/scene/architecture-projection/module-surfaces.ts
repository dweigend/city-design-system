import type { SurfaceAssignment } from '../surface';

/** Color and finish of the module-study slots: a white module body, a yellow selected body, a
 * red body without bearing, a clear cell offered for growth, an orange collar at every placed
 * joint (FORM-5), a cork gangway, a blue port picked as the first end and a red port that did
 * not fit. */
export const moduleStudySurfaces = {
	plinth: { color: '--model-ground', finish: 'matte' },
	module: { color: '--model-white', finish: 'matte', preserveColor: true },
	selected: { color: '--model-yellow', finish: 'matte', preserveColor: true },
	unsupported: { color: '--model-red', finish: 'matte', preserveColor: true },
	ghost: { color: '--model-acrylic', finish: 'glass' },
	collar: { color: '--model-orange', finish: 'matte', preserveColor: true },
	gangway: { color: '--model-cork', finish: 'matte', preserveColor: true },
	port: { color: '--model-blue', finish: 'matte', preserveColor: true },
	rejected: { color: '--model-red', finish: 'matte', preserveColor: true }
} as const satisfies SurfaceAssignment;
