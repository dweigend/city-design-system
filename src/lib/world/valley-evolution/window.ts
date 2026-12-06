import { defaults } from '../../../config/valley-evolution';
import type { Vec2 } from '../../core/geometry';
import { createUniformPolyline, readPolylineBend } from '../../core/polyline';
import type { SweepGrid } from '../../domain/sweep-record';
import type { Valley } from '../../domain/valley';

export type EvolutionWindow = Readonly<{
	origin: Vec2;
	bearing: number;
	length: number;
	width: number;
}>;

export function createEvolutionWindow(valley: Valley): EvolutionWindow {
	const xy = createUniformPolyline(valley.course.xy, defaults.bendProbeM);
	let selected = -1;
	let maximum = -Infinity;
	for (let i = 2; i < xy.length - 2; i += 2) {
		const [x, y] = [xy[i], xy[i + 1]];
		if (
			Math.abs(x) > defaults.forecastWindowLengthM / 2 ||
			Math.abs(y) > defaults.forecastWindowLengthM / 2
		)
			continue;
		const bend = Math.abs(readPolylineBend(xy, i).curvature);
		if (bend <= maximum) continue;
		selected = i;
		maximum = bend;
	}
	if (selected < 0) throw new RangeError('reach-too-short');
	return Object.freeze({
		origin: Object.freeze([xy[selected], xy[selected + 1]] as const),
		bearing: Math.atan2(xy[selected + 3] - xy[selected - 1], xy[selected + 2] - xy[selected - 2]),
		length: defaults.forecastWindowLengthM,
		width: defaults.forecastWindowWidthM
	});
}

export function createFrame(window: EvolutionWindow) {
	const {
		origin: [x, y],
		bearing,
		length,
		width
	} = window;
	if (![x, y, bearing, length, width].every(Number.isFinite) || !(length > 0 && width > 0))
		throw new RangeError('invalid-evolution-window');
	const u = Math.cos(bearing);
	const v = Math.sin(bearing);
	const toWorld = (localX: number, localY: number): Vec2 => [
		x + u * localX - v * localY,
		y + v * localX + u * localY
	];
	const toLocal = (worldX: number, worldY: number): Vec2 => [
		u * (worldX - x) + v * (worldY - y),
		u * (worldY - y) - v * (worldX - x)
	];
	return {
		toWorld,
		toLocal,
		window: Object.freeze({ ...window, origin: Object.freeze([x, y] as const) })
	};
}

export type Frame = ReturnType<typeof createFrame>;

export function createGrid(frame: Frame, padding: number, cell: number = defaults.cellM) {
	const { window, toWorld, toLocal } = frame;
	const columns = Math.ceil((window.length + 2 * padding) / cell) + 1;
	const rows = Math.ceil((window.width + 2 * padding) / cell) + 1;
	const offsetX = ((columns - 1) * cell) / 2;
	const offsetY = ((rows - 1) * cell) / 2;
	const grid: SweepGrid = {
		columns,
		rows,
		cell,
		bearing: window.bearing,
		origin: toWorld(-offsetX, -offsetY)
	};
	const coordinates = (x: number, y: number): Vec2 => {
		const [along, across] = toLocal(x, y);
		return [(along + offsetX) / cell, (across + offsetY) / cell];
	};
	const index = (column: number, row: number) =>
		column >= 0 && column < columns && row >= 0 && row < rows ? row * columns + column : -1;
	const position = (column: number, row: number) =>
		toWorld(column * cell - offsetX, row * cell - offsetY);
	const cellIndex = (x: number, y: number) => {
		const [column, row] = coordinates(x, y);
		return index(Math.round(column), Math.round(row));
	};
	return { grid, coordinates, index, position, cellIndex };
}

export type EvolutionGrid = ReturnType<typeof createGrid>;
