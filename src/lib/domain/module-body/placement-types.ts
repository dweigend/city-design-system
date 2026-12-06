import type { Vec3 } from '../../core/geometry';

/** Local shape applied to the occupied slots of one module. */
export type BodyPlacementParameters = Readonly<{
	body: string;
	frame: string;
	profile: 'cell-union' | 'box' | 'faceted-round';
	fill: Vec3;
	setbackM: number;
	/** Defaults to a founded fit. Centered fits preserve the local bounds centre. */
	seating?: 'foundation' | 'centered';
}>;
