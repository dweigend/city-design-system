import type { Vec2 } from '../../core/geometry';

export type SweepGrid = Readonly<{
	origin: Vec2;
	bearing: number;
	columns: number;
	rows: number;
	cell: number;
}>;

export type SweepEvent = Readonly<{ ordinal: number; share: number }>;

export type SweepStep = Readonly<{
	year: number;
	distances: ArrayLike<number>;
	cuts: ArrayLike<number>;
	/** Optional list of all occupied cells, each once, for sparse raster marking. */
	occupied?: Uint32Array;
	events?: ReadonlyMap<number, SweepEvent>;
	/** Newly abandoned cells still occupied immediately before an event. */
	beforeEvent?: ArrayLike<number>;
}>;

export type SweepVisit = Readonly<{
	leaveYear: number;
	deepest: number;
	event?: SweepEvent;
}>;
