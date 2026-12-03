import {
	defaults,
	canopyGrips,
	canopyPlatform,
	frontage
} from '../../../config/architecture-study';
import {
	createFacadeBands,
	type createTensionPatch,
	type TensionPatchSpec
} from '../../domain/envelope';
import { resolveSurfaces, type SurfaceAssignment } from '../surface';
import { box, studyStock } from './study-parts';

/** Fixed measured canopy grips in meters. */
export const canopySurvey = canopyGrips satisfies TensionPatchSpec;

const envelopeSurfaces = {
	'envelope-band': { color: '--model-cream', finish: 'matte' },
	'envelope-clip': { color: '--model-orange', finish: 'matte' },
	membrane: { color: '--model-pink', finish: 'matte' }
} as const satisfies SurfaceAssignment;

/** Draws a canopy patch and its supporting frontage. */
export function projectEnvelopeStudy(patch: ReturnType<typeof createTensionPatch>) {
	const bands = createFacadeBands({
		id: 'frontage',
		grips: frontage,
		bandCount: defaults.canopyBandCount,
		bandHeightM: defaults.canopyBandHeightM,
		pitchM: defaults.canopyBandPitchM
	});
	const intermediatePosts = frontage
		.slice(1, -1)
		.map(({ id, position: [x, y] }) =>
			box(
				id,
				[x, y, defaults.canopyPostHeightM / 2],
				[defaults.canopyPostWidthM, defaults.canopyPostWidthM, defaults.canopyPostHeightM]
			)
		);
	const stock = studyStock(
		'canopy-supports',
		[
			box('platform', canopyPlatform.center, canopyPlatform.size),
			...patch.anchors.map(({ name, position: [x, y, z] }) =>
				box(name, [x, y, z / 2], [defaults.canopyGripPostWidthM, defaults.canopyGripPostWidthM, z])
			),
			...intermediatePosts
		],
		{ color: '--model-roof', finish: 'matte' }
	);
	return {
		drawables: [
			...stock,
			...resolveSurfaces(bands, {
				'envelope-band': envelopeSurfaces['envelope-band'],
				'envelope-clip': envelopeSurfaces['envelope-clip']
			}),
			...resolveSurfaces(patch, {
				membrane: envelopeSurfaces.membrane,
				'envelope-clip': envelopeSurfaces['envelope-clip']
			}).map((part) => ({
				...part,
				id: `canopy/${part.id}`,
				...(part.id === 'membrane' && {
					creaseAngleRad: defaults.canopyCreaseAngle,
					faces: {
						top: defaults.canopyTopLight,
						lit: defaults.canopyLitLight,
						shadow: defaults.canopyLitLight
					}
				})
			}))
		],
		measurements: [
			{ id: 'frontage-bays', label: 'Frontage bays', value: frontage.length - 1 },
			{ id: 'canopy-grips', label: 'Surveyed canopy grips', value: patch.anchors.length }
		]
	};
}
