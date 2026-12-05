import type { Vec3 } from '../../core/geometry';

/** Local shape applied to the occupied slots of one module. */
export type BodyPlacementParameters = Readonly<{
	body: string;
	frame: string;
	profile: 'cell-union' | 'box' | 'faceted-round';
	fill: Vec3;
	setbackM: number;
}>;
