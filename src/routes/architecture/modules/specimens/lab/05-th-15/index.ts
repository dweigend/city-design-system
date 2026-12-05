import type { StudySpecimen } from '../../specimen';
import { CAMERA } from './dims';
import { readFocus } from './mesh';
import { buildSegA } from './seg-a';
import { buildSegB } from './seg-b';
import { buildSegC } from './seg-c';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** Lab run 05 (th-15, segments first): the three signature segments, each alone on the stage
 * under the shared camera. The pipeline fields are a minimal placeholder; `custom` draws. */
function segment(id: string, title: string, build: () => Drawable[]): StudySpecimen {
	return {
		id: `05-th-15-${id}`,
		title,
		seed: 15,
		site: { lengthM: 10, widthM: 10, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 1,
		system: 'stack',
		bodies: [{ module: 'placeholder', x: [0, 0], y: [0, 0], levels: [0, 0] }],
		camera: CAMERA,
		custom: () => {
			const drawables = build();
			return { drawables, focus: readFocus(drawables, CAMERA.marginM) };
		}
	};
}

export const th15Segments: readonly StudySpecimen[] = [
	segment('seg-a', 'Segment A · tall steep gable', buildSegA),
	segment('seg-b', 'Segment B · low wide gable with courtyard', buildSegB),
	segment('seg-c', 'Segment C · valley bridges and clerestory', buildSegC)
];
