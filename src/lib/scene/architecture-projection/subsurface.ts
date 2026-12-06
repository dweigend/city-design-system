import { defaults } from '../../../config/subsurface-study';
import { defaults as appearance } from '../../../config/architecture-study';
import {
	crossProduct,
	readLoopAreaVector,
	sum,
	scaled,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { SoilKind } from '../../domain/subsurface';
import type { ArchitectureSlot } from '../../world/architecture-graph';
import type { readIntegratedSubsurfaceStudy } from '../../world/architecture-studies';
import type { Drawable } from '../surface';
import { projectBodyGeometry } from './body-geometry';
import { moduleStudySurfaces } from './module-surfaces';

type Study = NonNullable<ReturnType<typeof readIntegratedSubsurfaceStudy>['model']>;
const water = '--sky-600';
const foliage = '--leaf-600';
const stratumColors = {
	humus: '--sediment-humus',
	cultural: '--ground-clay',
	'clay-silt': '--model-section-upper',
	'sand-gravel': '--ground-sand',
	'limestone-sandstone': '--sediment-limestone',
	bedrock: '--sediment-bedrock'
} as const satisfies Record<SoilKind, Drawable['color']>;

export const subsurfaceStudyFit = {
	bearing: defaults.cutawayBearingRad,
	elevation: defaults.cutawayElevationRad,
	fill: defaults.cutawayFill
};

function projectSoilPart({ id, slot, shape }: Part): Drawable {
	const surface = moduleStudySurfaces[slot as ArchitectureSlot];
	if (!surface) throw new RangeError(`Missing subsurface material for ${slot}`);
	return { id, shape, ...surface };
}

function projectLine(
	id: string,
	runs: readonly (readonly Vec3[])[],
	color: Drawable['color'],
	hidden: number = /* Exact arithmetic: default lines use visible fragments only. */ 0
): Drawable {
	const strokeSegments = runs.flatMap((points) =>
		points.slice(1).flatMap((point, index) => [...points[index], ...point])
	);
	return {
		id,
		color,
		shape: { kind: 'mesh', positions: [], indices: [] },
		finish: 'line',
		fillVisible: false,
		strokeSegments,
		stroke: {
			color,
			width: appearance.sectionStrokePx,
			opacity: /* Exact arithmetic: full opacity. */ 1,
			hidden
		}
	};
}

function projectColonies(study: Study): Drawable[] {
	return study.patches.flatMap(({ id, particles }) => {
		const face = study.faces.find((item) => item.id === id);
		if (!face) return [];
		const normal = unitVector(readLoopAreaVector(face.outer));
		const up: Vec3 = /* Exact arithmetic: positive world vertical. */ [0, 0, 1];
		const alongX: Vec3 = /* Exact arithmetic: the positive X axis. */ [1, 0, 0];
		const u = unitVector(crossProduct(normal, face.kind === 'roof' ? alongX : up));
		const v = crossProduct(normal, u);
		const offset = scaled(normal, defaults.colonyOverlayM);
		const a = scaled(u, defaults.colonyPatchRadiusM);
		const b = scaled(v, defaults.colonyPatchRadiusM);
		return particles.map(({ sampleId, position }) => {
			const p = sum(position, offset);
			const ring = [
				sum(p, a),
				sum(p, b),
				sum(p, scaled(a, /* Exact arithmetic: opposite direction. */ -1)),
				sum(p, scaled(b, /* Exact arithmetic: opposite direction. */ -1))
			];
			const indices = /* Exact arithmetic: triangulate the four-point patch. */ [0, 1, 2, 0, 2, 3];
			return {
				id: encodeKey(['colony', sampleId]),
				color: foliage,
				finish: 'matte',
				preserveColor: true,
				shape: { kind: 'mesh', positions: ring.flat(), indices }
			};
		});
	});
}

function readSectionFoundations({ section, obstacles }: Study['site']) {
	if (!section) return new Set(obstacles.map(({ id }) => id));
	const { min, max } = section.plan;
	return new Set(
		obstacles
			.filter(({ bounds }) =>
				min.every((edge, axis) => edge < bounds.max[axis] && max[axis] > bounds.min[axis])
			)
			.map(({ id }) => id)
	);
}

function projectBearingLines({ cores, site }: Study, visible: ReadonlySet<string>) {
	const rootLines = cores.flatMap(({ structure }) => {
		const joints = new Map(structure.joints.map(({ id, position }) => [id, position]));
		return structure.members.flatMap(({ from, to }) => {
			const a = joints.get(from);
			const b = joints.get(to);
			return a && b ? [[a, b]] : [];
		});
	});
	const piles = site.footings.flatMap(({ address, kind, bounds: { min, max } }) => {
		if (kind !== 'pile' || !visible.has(address)) return [];
		const x = (min[0] + max[0]) / 2;
		const y = (min[1] + max[1]) / 2;
		return [
			[
				[x, y, max[2]],
				[x, y, min[2]]
			] satisfies readonly Vec3[]
		];
	});
	return projectLine(
		'foundation-load-paths',
		[...rootLines, ...piles],
		'--ink-2',
		defaults.hiddenRootOpacity
	);
}

export function projectSubsurfaceStudy(study: Study): Drawable[] {
	const { site, cores, plants, faces } = study;
	const layers = new Map((site.section?.parts ?? []).map(({ id, stratum }) => [id, stratum]));
	const foundations = readSectionFoundations(site);
	const works = site.parts.filter(({ slot, id }) => slot !== 'foundation' || foundations.has(id));
	const ground = works.map((part) => {
		const layer = layers.get(part.id);
		const painted = projectSoilPart(part);
		return layer
			? {
					...painted,
					color: stratumColors[layer],
					strokeSegments: [],
					hatch: /* Exact arithmetic: soil intervals are rendered without hatch. */ 0
				}
			: painted;
	});
	const vegetation = plants.flatMap(({ parts }) =>
		parts
			.filter(({ slot }) => slot !== 'root')
			.map(({ id, shape }): Drawable => ({
				id,
				shape,
				finish: 'matte',
				color: foliage,
				preserveColor: true
			}))
	);
	const roots = plants.flatMap(({ roots }) => roots.map(({ points }) => points));
	const groundwater = site.section?.groundwater ?? [];
	const built = projectBodyGeometry(
		{
			faces: faces.map((face) => ({
				parent: face.body,
				slot: 'module',
				outerM: face.outer,
				holesM: face.kind === 'facade' ? face.holes : []
			}))
		},
		[]
	);
	return [
		...ground,
		...built,
		...projectColonies(study),
		...vegetation,
		...cores.flatMap(({ parts }) => parts.map(projectSoilPart)),
		projectBearingLines(study, foundations),
		projectLine('root-hairlines', roots, '--model-cork', defaults.hiddenRootOpacity),
		projectLine(
			'groundwater',
			groundwater.map((ring) => [...ring, ring[0]]),
			water
		)
	];
}
