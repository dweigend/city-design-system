import type { Vec2 } from '../../core/geometry';
import type { PlanPolygon } from './plan-polygon';

export type ParcelDimensions = Readonly<{
	widthM: readonly [number, number];
	depthM: readonly [number, number];
	areaM2: readonly [number, number];
	aspectMax: number;
	aspectClass?: 'medieval';
	doorWidthM: number;
	setbackM: number;
}>;

export type SubdivisionPolicy = Readonly<{
	quantumM: number;
	maxBlockExtentM: number;
	areaToleranceM2: number;
	overlapToleranceM2: number;
	minimumEdgeM: number;
	laneToleranceM: number;
	areaVariationMax: number;
	widthVariationMax: number;
	maxCandidates: number;
	fitStations: number;
	courtDepthM?: number;
}>;

export type BoundaryInterval = Readonly<{
	id: string;
	from: Vec2;
	to: Vec2;
}> &
	(
		| Readonly<{ kind: 'water' | 'court' | 'passage' | 'rear' }>
		| Readonly<{
				kind: 'lane';
				logicalLaneId: string;
				side: string;
				chainageM: readonly [number, number];
				centerline: readonly [Vec2, Vec2];
		  }>
	);

export type SubdivisionInput = Readonly<{
	blockId: string;
	seed: number;
	grossOutline?: readonly Vec2[];
	boundary: PlanPolygon;
	intervals: readonly BoundaryInterval[];
	tier: ParcelDimensions;
	policy: SubdivisionPolicy;
}> &
	(
		| Readonly<{ mode: 'obb' | 'frontage-strip' | 'single' | 'skeleton' }>
		| Readonly<{ mode: 'voronoi'; requireLaneAccess: false; fieldAxis: Vec2 }>
	);

export type SubdivisionGate =
	| 'precision'
	| 'geometry'
	| 'conservation'
	| 'topology'
	| 'access'
	| 'dimensions'
	| 'fit'
	| 'aspect'
	| 'angles'
	| 'alignment'
	| 'uniformity';

export type ParcelInterval = Readonly<{
	id: string;
	points: readonly [Vec2, Vec2];
	kind: BoundaryInterval['kind'] | 'party' | 'side';
	source?: BoundaryInterval;
	chainageM?: readonly [number, number];
	neighborId?: string;
}>;

export type PlannedLot = Readonly<{
	id: string;
	outline: readonly Vec2[];
	lineage: readonly (number | string)[];
	intervals: readonly ParcelInterval[];
	areaM2: number;
	widthM: number;
	depthM: number;
	aspect: number;
	inheritedAnglesDeg: readonly number[];
	frontage?: Readonly<{
		logicalLaneId: string;
		side: string;
		midpoint: Vec2;
		inwardDirection: readonly [number, number];
		portal: Readonly<{ id: string; position: Vec2; intervalId: string }>;
		approach: Readonly<{
			door: Vec2;
			entranceEdge: readonly [Vec2, Vec2];
			tap: Vec2;
			tapId: string;
			points: readonly Vec2[];
		}>;
		witness: readonly Vec2[];
		buildableFootprint: readonly Vec2[];
	}>;
}>;

export type SubdivisionResult =
	| Readonly<{
			status: 'partition';
			blockId: string;
			lots: readonly PlannedLot[];
			remainder: readonly {
				id: string;
				kind: 'court';
				outline: readonly Vec2[];
				intervals: readonly ParcelInterval[];
			}[];
			measures: Readonly<{
				netAreaM2: number;
				lotAreaM2: number;
				remainderAreaM2: number;
				outsideM2: number;
				uncoveredM2: number;
				overlapM2: number;
				unsnappedErrorM2: number;
				snapBudgetM2: number;
				areaVariation: number;
				widthVariation: number;
			}>;
			attempted: number;
	  }>
	| Readonly<{
			status: 'rejected';
			blockId: string;
			mode: SubdivisionInput['mode'];
			reason: 'invalid-input' | 'unsupported-geometry' | 'incompatible' | 'search-exhausted';
			constraint: SubdivisionGate;
			attempted: number;
			candidates: readonly string[];
			measures: Readonly<Record<string, number>>;
	  }>;
