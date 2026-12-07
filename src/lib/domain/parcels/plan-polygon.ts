import type { Vec2 } from '../../core/geometry';

/** A simple oriented outer ring and any clockwise holes, in horizontal meters. */
export type PlanPolygon = readonly (readonly Vec2[])[];
