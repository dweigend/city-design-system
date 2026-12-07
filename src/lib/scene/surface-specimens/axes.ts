import type { Vec3 } from '../../core/geometry';

// Exact arithmetic: unit axes of the world frame, Z up.
export const axes = Object.freeze({
	east: /* Exact arithmetic: unit direction along a world axis. */ [1, 0, 0] as Vec3,
	west: /* Exact arithmetic: unit direction along a world axis. */ [-1, 0, 0] as Vec3,
	north: /* Exact arithmetic: unit direction along a world axis. */ [0, 1, 0] as Vec3,
	south: /* Exact arithmetic: unit direction along a world axis. */ [0, -1, 0] as Vec3,
	up: /* Exact arithmetic: unit direction along a world axis. */ [0, 0, 1] as Vec3
});
