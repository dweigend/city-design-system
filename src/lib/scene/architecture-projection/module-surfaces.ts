import type { SurfaceAssignment } from '../surface';

/** Color and finish of the module-study slots: a white module on a blue deck, an orange
 * collar at every contact (FORM-5), a cork gangway, a red module without support and a clear
 * growth bay. */
export const moduleStudySurfaces = {
	plinth: { color: '--model-ground', finish: 'matte' },
	module: { color: '--model-white', finish: 'matte', preserveColor: true },
	unsupported: { color: '--model-red', finish: 'matte', preserveColor: true },
	ghost: { color: '--model-acrylic', finish: 'glass' },
	collar: { color: '--model-orange', finish: 'matte', preserveColor: true },
	slab: { color: '--model-blue', finish: 'matte', preserveColor: true },
	gangway: { color: '--model-cork', finish: 'matte', preserveColor: true }
} as const satisfies SurfaceAssignment;
