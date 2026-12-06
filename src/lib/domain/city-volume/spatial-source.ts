import { scaled, type Bounds3, type Vec3 } from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { bcc, fcc, freudenthal, octet } from './spatial-crystals';
import {
	hexColumnStep,
	hexPrism,
	hexRadius,
	octreeField,
	voronoiCoverage,
	voronoiField
} from './spatial-fields';
import type { Polyhedron } from './spatial-polyhedron';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;
const tileMin: Vec3 = /* Exact arithmetic: minimum corner of one unit tile. */ [0, 0, 0];
const tileMax: Vec3 = /* Exact arithmetic: maximum corner of one unit tile. */ [1, 1, 1];
const crystalMin: Vec3 =
	/* Exact arithmetic: minimum corner of a crystal with axial radius one. */ [-1, -1, -1];
const halfTileMin: Vec3 = /* Exact arithmetic: BCC axial radius is half a tile. */ [
	-0.5, -0.5, -0.5
];
const voronoiMin = scaled(tileMax, spatialLatticeConfig.voronoiSiteInset - voronoiCoverage);
const voronoiMax = scaled(tileMax, 1 - spatialLatticeConfig.voronoiSiteInset + voronoiCoverage);
const unitTile = { min: tileMin, max: tileMax };
const wideCrystal = { min: crystalMin, max: tileMax };
const { spatialPitchLevels: pitch, wideCrystalPitchLevels: crystalPitch } = spatialLatticeConfig;

type TileSource = {
	field: (seed: number) => (tile: Vec3) => Polyhedron[];
	extent: Bounds3;
	pitchLevels: number;
	stepX?: number;
};

export const spatialSources = {
	freudenthal: { field: () => freudenthal, extent: unitTile, pitchLevels: pitch },
	octet: { field: () => octet, extent: wideCrystal, pitchLevels: crystalPitch },
	bcc: { field: () => bcc, extent: { min: halfTileMin, max: tileMax }, pitchLevels: pitch },
	fcc: { field: () => fcc, extent: wideCrystal, pitchLevels: crystalPitch },
	'voronoi-3d': {
		field: voronoiField,
		extent: { min: voronoiMin, max: voronoiMax },
		pitchLevels: pitch
	},
	octree: { field: octreeField, extent: unitTile, pitchLevels: pitch },
	'hex-prism': {
		field: () => hexPrism,
		extent: {
			min: /* Exact arithmetic: hex radius, half-row, and lower storey plane. */ [
				-hexRadius,
				-0.5,
				0
			],
			max: /* Exact arithmetic: hex radius, outer staggered row, and upper storey plane. */ [
				hexRadius,
				1,
				1
			]
		},
		pitchLevels: pitch,
		stepX: hexColumnStep
	}
} satisfies Record<string, TileSource>;

/** A space-filling crystal or spatial field clipped to the addressed build envelope. */
export type SpatialLatticeVariant = keyof typeof spatialSources;

/** IDs of the space-filling lattice variants, in display order. */
export const spatialLatticeVariants = Object.freeze(
	Object.keys(spatialSources) as SpatialLatticeVariant[]
);

function overlaps(a: Bounds3, b: Bounds3) {
	return (
		a.min[0] < b.max[0] - tolerance &&
		b.min[0] < a.max[0] - tolerance &&
		a.min[1] < b.max[1] - tolerance &&
		b.min[1] < a.max[1] - tolerance &&
		a.min[2] < b.max[2] - tolerance &&
		b.min[2] < a.max[2] - tolerance
	);
}

function shellBounds(faces: Polyhedron): Bounds3 {
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (const ring of faces) {
		for (const point of ring) {
			min[0] = Math.min(min[0], point[0]);
			min[1] = Math.min(min[1], point[1]);
			min[2] = Math.min(min[2], point[2]);
			max[0] = Math.max(max[0], point[0]);
			max[1] = Math.max(max[1], point[1]);
			max[2] = Math.max(max[2], point[2]);
		}
	}
	if (min[0] === Infinity) throw new Error('Broken invariant: spatial cell bounds');
	return { min, max };
}

export function spatialCells(
	{ field, extent: sourceExtent, stepX = /* Exact arithmetic: unit tile step. */ 1 }: TileSource,
	seed: number
) {
	const build = field(seed);
	type Cells = { id: string; faces: Polyhedron; extent: Bounds3 }[];
	const cache = new Map<number, Map<number, Map<number, Cells>>>();
	function read(x: number, y: number, z: number) {
		let columns = cache.get(x);
		if (!columns) cache.set(x, (columns = new Map<number, Map<number, Cells>>()));
		let heights = columns.get(y);
		if (!heights) columns.set(y, (heights = new Map<number, Cells>()));
		const known = heights.get(z);
		if (known) return known;
		const key = `${x},${y},${z}`;
		const cells = build([x, y, z]).map((faces, part) => ({
			id: `${key}/${part}`,
			faces,
			extent: shellBounds(faces)
		}));
		heights.set(z, cells);
		return cells;
	}
	return function* (extent: Bounds3) {
		const { min: low, max: high } = sourceExtent;
		const min: Vec3 = [
			Math.floor((extent.min[0] - high[0] + tolerance) / stepX) + 1,
			Math.floor(extent.min[1] - high[1] + tolerance) + 1,
			Math.floor(extent.min[2] - high[2] + tolerance) + 1
		];
		const max: Vec3 = [
			Math.ceil((extent.max[0] - low[0] - tolerance) / stepX) - 1,
			Math.ceil(extent.max[1] - low[1] - tolerance) - 1,
			Math.ceil(extent.max[2] - low[2] - tolerance) - 1
		];
		if (![...min, ...max].every(Number.isSafeInteger))
			throw new RangeError('Spatial tiles lie outside the safe address range');
		for (let x = min[0]; x <= max[0]; x++)
			for (let y = min[1]; y <= max[1]; y++)
				for (let z = min[2]; z <= max[2]; z++)
					for (const cell of read(x, y, z)) if (overlaps(extent, cell.extent)) yield cell;
	};
}
