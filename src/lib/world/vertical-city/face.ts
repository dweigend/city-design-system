import type { Vec3 } from '../../core/geometry';
import type { PortFrame } from '../../core/object';
import type { FineCell } from '../../domain/cell-space';

export function face(cell: FineCell, side: number, height: number) {
	const [x, y] = cell.quad[side];
	const [a, b] = cell.quad[(side + 1) % cell.quad.length];
	const length = Math.hypot(a - x, b - y);
	const u: Vec3 = /* Exact arithmetic: the face edge lies in the XY plane. */ [
		(a - x) / length,
		(b - y) / length,
		0
	];
	const frame: PortFrame = {
		origin: [(x + a) / 2, (y + b) / 2, height],
		u,
		v: /* Exact arithmetic: positive Z is vertical. */ [0, 0, 1],
		normal: /* Exact arithmetic: exterior normal is in the XY plane. */ [u[1], -u[0], 0]
	};
	return { frame, length };
}
