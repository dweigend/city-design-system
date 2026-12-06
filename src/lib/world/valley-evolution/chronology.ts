import { scrollIntervalYears } from '../../domain/floodplain';
import { readSweep, type SweepRecord } from '../../domain/sweep-record';
import type { EvolutionGrid } from './window';

function readMigrationVisit(record: SweepRecord, index: number, year: number) {
	const visit = readSweep(record, index, year);
	return visit?.event ? undefined : visit;
}

export function readChronology(
	record: SweepRecord,
	layout: EvolutionGrid,
	x: number,
	y: number,
	year: number
) {
	const [column, row] = layout.coordinates(x, y);
	const i = Math.round(column);
	const j = Math.round(row);
	const index = layout.index(i, j);
	const visit = readSweep(record, index, year);
	if (!visit || visit.event)
		return { index, visit, spacingCells: /* Exact arithmetic: no readable tread spacing. */ 0 };
	const xSide = column < i ? -1 : 1;
	const ySide = row < j ? -1 : 1;
	const east = readMigrationVisit(record, layout.index(i + xSide, j), year);
	const north = readMigrationVisit(record, layout.index(i, j + ySide), year);
	const diagonal = readMigrationVisit(record, layout.index(i + xSide, j + ySide), year);
	if (!east || !north || !diagonal)
		return { index, visit, spacingCells: /* Exact arithmetic: no readable tread spacing. */ 0 };
	const t = Math.abs(column - i);
	const s = Math.abs(row - j);
	const dx = east.leaveYear - visit.leaveYear;
	const dy = north.leaveYear - visit.leaveYear;
	const leaveYear =
		(1 - s) * (visit.leaveYear + t * dx) + s * ((1 - t) * north.leaveYear + t * diagonal.leaveYear);
	const gradient = Math.sqrt(dx * dx + dy * dy);
	return {
		index,
		visit: { ...visit, leaveYear },
		spacingCells: gradient === 0 ? Infinity : scrollIntervalYears / gradient
	};
}
