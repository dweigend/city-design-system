import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';

/** Lab-run 04: rapid-prototype variants of test house th-15, each a fixed drawable set. */
export type LabCamera = StudySpecimen['camera'];
export type LabVariant = Readonly<{
	id: string;
	title: string;
	camera: LabCamera;
	build: () => Readonly<{ drawables: readonly Drawable[]; focus: Bounds3 }>;
}>;

type VariantModule = { variant: LabVariant };

/** Vite replaces the glob at build time; plain Bun tests see no variants. */
function discover(): Record<string, VariantModule> {
	try {
		return import.meta.glob<VariantModule>(['./v*.ts', './r2-*.ts', './r3-*.ts'], {
			eager: true
		});
	} catch {
		return {};
	}
}

function toSpecimen(variant: LabVariant): StudySpecimen {
	return {
		id: variant.id,
		title: variant.title,
		seed: 15,
		site: { lengthM: 20, widthM: 20, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 3,
		system: 'stack',
		bodies: [],
		camera: variant.camera,
		customDrawables: variant.build
	};
}

export const th15LabSpecimens: readonly StudySpecimen[] = Object.entries(discover())
	.sort(([a], [b]) => a.localeCompare(b))
	.map(([, module]) => toSpecimen(module.variant));
