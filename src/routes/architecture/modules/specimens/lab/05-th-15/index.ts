import type { StudySpecimen } from '../../specimen';
import { CAMERA } from './dims';
import { readFocus } from './mesh';
import { buildSegA } from './seg-a';
import { buildSegB } from './seg-b';
import { buildSegC } from './seg-c';
import { buildHouse, buildHouseR3, buildHouseSurface } from './house';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** Lab run 05 (th-15, segments first) under the shared camera. The pipeline fields are a minimal
 * placeholder; `custom` draws. */
function specimen(id: string, title: string, build: () => Drawable[]): StudySpecimen {
	return {
		id,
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

/** Round 1: the three signature segments, each alone on the stage. */
export const th15Segments: readonly StudySpecimen[] = [
	specimen('05-th-15-seg-a', 'Segment A · tall steep gable', buildSegA),
	specimen('05-th-15-seg-b', 'Segment B · low wide gable with courtyard', buildSegB),
	specimen('05-th-15-seg-c', 'Segment C · valley bridges and clerestory', buildSegC)
];

/** Round 2: the raw union of the unmodified segments, and the cleaned welded assembly. */
export const th15Assemblies: readonly StudySpecimen[] = [
	specimen('05-th-15-r2a', 'th-15 · raw segment union', () => [
		...buildSegA(),
		...buildSegB(),
		...buildSegC()
	]),
	specimen('05-th-15-r2b', 'th-15 · welded clean assembly', buildHouse)
];

/** Round 3: the calibrated proportions and openings with outlines, and the same plan in three
 * concrete tones by exposure without outlines. */
export const th15Finals: readonly StudySpecimen[] = [
	specimen('05-th-15-r3a', 'th-15 · calibrated openings', buildHouseR3),
	specimen('05-th-15', 'th-15 · twin gables around a courtyard', buildHouseSurface)
];
