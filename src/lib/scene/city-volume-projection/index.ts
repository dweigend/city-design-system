/** Module: Projects city terrain, building stock and lattice members with focus policies. */
import { cityProjectionDefaultSeed } from '../../../config/city-volume-projection';
import type { Vec2, Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { bounds, PlaceableObject, type Footprint } from '../../core/object';
import {
	columnRoof,
	createCityTaper,
	levelHeight,
	type CityColumn,
	type CityLattice,
	type CityTaper,
	type DistrictKind
} from '../../domain/city-volume';
import { districtSurfaces, planningStudy, resolveSurfaces, type Drawable } from '../surface';
import { envelopeMeshes } from './envelope';
import { latticeMesh } from './lattice';
import { blockMeshes } from './blocks';
import type { CityDrawable } from './drawable';
import { shadowBands, shadowMesh } from './shadow';

type Frame = Readonly<{ footprint: Footprint; toLocal: (x: number, y: number) => Vec2 }>;
/** Maps the camera framing to continuous detail and height presentation. */
export {
	/** The default city camera keeps its existing tilt and height scaling as the frame widens. */
	cityCameraHeightPreset,
	/** Camera elevation in radians for a true horizontal frame width in meters. */
	cityElevation,
	/** Smooth detail weights and vertical scale for a fitted city. */
	cityProfile,
	/** Camera elevation and height scaling parameters. */
	type CityCameraHeightPreset
} from './profile';
/** Camera bearing and frame fill of the city picture. */
export {
	/** Default bearing of the city camera from north in radians. */
	cityCameraBearingRad,
	/** Minimum requested city camera frame width in meters. */
	cityCameraMinimumWidthM,
	/** Share of the carrier width used for the default growth frame. */
	cityGrowthFrameShare,
	/** Fraction of the initial city frame occupied by the flat-ground fit. */
	cityFrameFillFlat,
	/** Fraction removed from the default city fit per unit of relief. */
	cityFrameFillPerRelief
} from '../../../config/city-volume-projection';
/** Projects the terrain and the city plan in one frame. */
export { projectCityTerrain } from './terrain';
/** Projects lane reserves and holding polygons directly in plan. */
export { projectParcelPlanView } from './parcel-plan';
/** Projects a schematic lattice with one chord per storey. */
export { projectStoreyLattice } from './storey-lattice';

/** Resolves the focus choices a city picture offers and the one in effect. */
export {
	/** Resolves available focus choices, their order, the active choice, and its analysis colors. */
	cityFocus,
	/** What a city picture holds besides terrain and water. */
	type CityContent,
	/** A choice in the city's focus menu. */
	type FocusChoice,
	/** A projection row in the city preset. */
	type Subsystem
} from './focus';
export {
	/** The city page vocabulary and display levels. */
	cityFocusPreset,
	/** Preferred focus for the ground plan and studies with buildings. */
	cityFocusDefaults
} from './focus-policy';
export {
	/** Styles terrain, envelope and lattice by focus as the camera moves. */
	cityPresentation,
	/** Upper storey tick of the city height scale. */
	cityHeightScaleStoreys
} from './presentation';

/** Ordered district kinds of the default city projection. */
export const cityDistrictKinds = Object.freeze(['detached', 'block', 'center'] as const);

/** A drawable of the city volume with its focus metadata. */
export type { CityDrawable } from './drawable';

/** Projects the city's outer roof and exposed walls, grouped by district kind, height and the
 * seeded pencil draw of stock, with their storey lines. Every envelope vertex carries its taper
 * offset. Each column also gets its simplest drawing, a plain box inset by a street, and each kind
 * two bands of ground shade under these boxes. An empty plan returns no drawables or focus. The
 * envelope follows the common level planes in true world meters. The kinds select and order
 * the stock, using the city preset when omitted. */
export function projectCityDistricts(
	columns: readonly CityColumn[],
	datumZ: number,
	frame: Frame,
	taper?: CityTaper,
	seed: number = cityProjectionDefaultSeed,
	kinds: readonly DistrictKind[] = cityDistrictKinds,
	levelHeightM = levelHeight
) {
	const selected = new Set(kinds);
	if (selected.size !== kinds.length) throw new RangeError('Duplicate district kind');
	const slots = [...kinds, 'shadow'] as const;
	const surfaces = {
		...Object.fromEntries(kinds.map((kind) => [kind, districtSurfaces[kind]])),
		shadow: districtSurfaces.shadow
	};
	const visibleColumns =
		kinds === cityDistrictKinds ? columns : columns.filter(({ kind }) => selected.has(kind));
	const patches = envelopeMeshes(
		columns,
		datumZ,
		frame.toLocal,
		taper ?? createCityTaper(columns, datumZ, levelHeightM),
		seed,
		kinds === cityDistrictKinds ? undefined : selected,
		levelHeightM
	);
	const blocks = blockMeshes(visibleColumns, datumZ, frame.toLocal, seed, levelHeightM);
	const cells = visibleColumns.map((column) => ({
		kind: column.kind,
		ring: column.corners.map(({ position: [x, y, z] }): Vec3 => [...frame.toLocal(x, y), z]),
		top: columnRoof(column, datumZ, levelHeightM)
	}));
	const shades = (['contact', 'cast'] as const).flatMap((role) =>
		[true, false].flatMap((boxShade) =>
			kinds.flatMap((kind) => {
				const footprints = boxShade
					? [...blocks.values()]
							.filter((part) => part.kind === kind)
							.flatMap(({ footprints }) => footprints)
					: cells.filter((cell) => cell.kind === kind);
				if (!footprints.length) return [];
				const { shape, warp } = shadowMesh(footprints, shadowBands[role]);
				const id = `${kind}/${boxShade ? 'block' : 'envelope'}/${role}`;
				return [{ id, kind, role, boxShade, shape, warp }];
			})
		)
	);
	const object = PlaceableObject.create({
		id: 'districts',
		slots,
		parts: [
			...slots.flatMap((slot) =>
				[...patches]
					.filter(([, patch]) => patch.kind === slot)
					.map(([id, { shape }]) => ({ id, slot, shape }))
			),
			...slots.flatMap((slot) =>
				[...blocks]
					.filter(([, part]) => part.kind === slot)
					.map(([id, { shape }]) => ({ id, slot, shape }))
			),
			...shades.map(({ id, shape }) => ({ id, slot: 'shadow', shape }))
		],
		footprint: frame.footprint,
		anchors: []
	});
	const parts = resolveSurfaces(object, surfaces);
	const drawables: CityDrawable[] = parts.flatMap((part): CityDrawable[] => {
		const shade = shades.find(({ id }) => id === part.id);
		if (shade)
			return [
				{
					...part,
					kind: shade.kind,
					levels: /* Exact arithmetic: this drawable reports no levels. */ 0,
					drawn: false,
					role: shade.role,
					boxShade: shade.boxShade,
					warp: {
						fill: shade.warp,
						amount: /* Exact arithmetic: zero leaves positions unwarped. */ 0
					}
				}
			];
		const block = blocks.get(part.id);
		if (block) {
			const box: CityDrawable = {
				...part,
				kind: block.kind,
				levels: /* Exact arithmetic: this drawable reports no levels. */ 0,
				drawn: block.drawn,
				role: 'block',
				strokeSegments: block.walls
			};
			return [
				box,
				strokeSibling(box, 'block-roof', block.roof),
				strokeSibling(box, 'block-storeys', block.storeys)
			];
		}
		const patch = required(patches.get(part.id), 'envelope patch');
		const { kind, levels, drawn, taper: offsets, wires } = patch;
		const body: CityDrawable = {
			...part,
			kind,
			levels,
			drawn,
			role: 'body',
			strokeSegments: [...wires.walls.values()].flat(),
			warp: {
				fill: offsets.fill,
				stroke: offsets.walls,
				amount: /* Exact arithmetic: zero leaves positions unwarped. */ 0
			}
		};
		const siblings = (['roof', 'storeys', 'joints'] as const)
			.filter((set) => wires[set].size)
			.map((set) =>
				strokeSibling(body, set, [...wires[set].values()].flat(), {
					fill: offsets.fill.slice(0, /* Exact arithmetic: three packed XY offsets. */ 6),
					stroke: offsets[set],
					amount: /* Exact arithmetic: zero leaves positions unwarped. */ 0
				})
			);
		return [body, ...siblings];
	});
	const bodies = object.parts.filter(({ id }) => patches.has(id));
	function* points(): IterableIterator<Vec3> {
		for (const { shape } of bodies) {
			if (shape.kind !== 'mesh') continue;
			const { positions } = shape;
			for (let i = 0; i < positions.length; i += 3)
				yield [positions[i], positions[i + 1], positions[i + 2]];
		}
	}
	return {
		object,
		drawables,
		focus: bodies.length ? bounds({ ...object, parts: bodies }) : undefined,
		points
	};
}

/** A stroke-only drawable beside a body: the body's first triangle as an unseen fill, and its own
 * segments and stroke offsets. */
function strokeSibling(
	body: CityDrawable,
	role: CityDrawable['role'],
	strokeSegments: readonly number[],
	warp?: CityDrawable['warp']
): CityDrawable {
	const positions =
		body.shape.kind === 'mesh'
			? body.shape.positions.slice(0, /* Exact arithmetic: three packed XYZ vertices. */ 9)
			: [];
	return {
		...body,
		id: `${body.id}/${role}`,
		role,
		shape: {
			kind: 'mesh',
			positions,
			indices: /* Exact arithmetic: indices of one triangle. */ [0, 1, 2]
		},
		fillVisible: false,
		strokeSegments,
		...(warp ? { warp } : {})
	};
}

/** Projects only the lattice's members and joints into the local terrain frame, members by rank,
 * with the taper offset of every joint and member end. */
export function projectCityLattice(
	lattice: CityLattice,
	frame: Frame,
	taper: CityTaper = () => /* Exact arithmetic: no taper produces the zero XY offset. */ [0, 0],
	storeyGrid?: Readonly<{ datumZ: number; levelHeightM: number }>
) {
	const { geometry, jointTaper, wires, offsets } = latticeMesh(
		lattice,
		frame.toLocal,
		taper,
		storeyGrid
	);
	const object = PlaceableObject.create({
		id: 'lattice',
		slots: ['lattice'],
		parts: geometry.indices.length ? [{ id: 'lattice', slot: 'lattice', shape: geometry }] : [],
		footprint: frame.footprint,
		anchors: []
	});
	return {
		object,
		drawables: resolveSurfaces(object, planningStudy).flatMap((part): Drawable[] => {
			if (part.shape.kind !== 'mesh') throw new Error('Expected lattice joints');
			const shape = {
				kind: 'mesh' as const,
				positions: part.shape.positions.slice(
					0,
					/* Exact arithmetic: three packed XYZ vertices. */ 9
				),
				indices: /* Exact arithmetic: indices of one triangle. */ [0, 1, 2]
			};
			const first = jointTaper.slice(0, /* Exact arithmetic: three packed XY offsets. */ 6);
			return [
				{
					...part,
					strokeSegments: wires.rims,
					warp: {
						fill: jointTaper,
						stroke: offsets.rims,
						amount: /* Exact arithmetic: zero leaves positions unwarped. */ 0
					}
				},
				...(['uprights', 'detail', 'storeys'] as const)
					.filter((id) => id !== 'storeys' || wires.storeys.length > 0)
					.map((id) => ({
						...part,
						id,
						shape,
						fillVisible: false,
						strokeSegments: wires[id],
						warp: {
							fill: first,
							stroke: offsets[id],
							amount: /* Exact arithmetic: zero leaves positions unwarped. */ 0
						}
					}))
			];
		})
	};
}

/** Reads the exact study and coarse district columns for occupied City. */
export { readCityStockWindow } from './study';

export {
	/** Projects occupied holdings and their vertical connections. */
	readCityStock
} from './stock';
export {
	/** Creates a seeded city study that reuses its plan and terrain across height changes. */
	createCityStudy,
	/** Collects city geometry, readings and framing data for a preset. */
	projectCityStudy,
	/** Validates the layer boundaries and restores city body metadata for presentation. */
	readCityStudyLayers,
	/** Projects plan and holding overlays without drawing merged interior edges. */
	projectCityPlan,
	/** Streams the vertices bounding the untapered city envelope. */
	readCitySubjectPoints,
	/** Metadata for the viewport-dependent city presenter. */
	type CityStageData,
	/** Presentation tags carried alongside a city body. */
	type CityBodyData,
	/** Input fields shared by the four city studies. */
	cityStudyInputs,
	/** Input field selecting the city carrier above the plan. */
	cityLatticeInput
} from './preset';

/** Projects recorded settlement growth with the City's terrain, stock and district surfaces. */
export { createCityGrowthProjection } from './growth';
