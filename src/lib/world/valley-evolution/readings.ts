import { defaults } from '../../../config/valley-evolution';
import { polylineLength, sinuosity } from '../../core/polyline';
import type { ChannelCutoff } from '../../domain/channel-migration';
import { readSweep, type SweepRecord } from '../../domain/sweep-record';
import type { Valley } from '../../domain/valley';
import type { EvolutionGrid } from './window';

function readFloor(base: Valley, visible: EvolutionGrid, sweep: EvolutionGrid) {
	const { columns, rows } = visible.grid;
	return Array.from({ length: columns * rows }, (_, i) => {
		const point = visible.position(i % columns, Math.floor(i / columns));
		const { height, water } = base.sampleTerrain(...point);
		return {
			cell: sweep.cellIndex(...point),
			isFloor: height - water <= defaults.terraceResistanceHeightM
		};
	});
}

export function createReadings(
	base: Valley,
	visible: EvolutionGrid,
	sweep: EvolutionGrid,
	record: SweepRecord,
	cutoffs: readonly ChannelCutoff[],
	readYear: (year: number) => Valley
) {
	let floor: ReturnType<typeof readFloor> | undefined;
	return (year: number) => {
		const { course } = readYear(year);
		floor ??= readFloor(base, visible, sweep);
		let swept = 0;
		let area = 0;
		for (const { cell, isFloor } of floor) {
			const hasDeparted = readSweep(record, cell, year) !== undefined;
			if (hasDeparted) swept++;
			if (isFloor || hasDeparted) area++;
		}
		return Object.freeze({
			sinuosity: sinuosity(course.xy),
			riverLength: polylineLength(course.xy),
			sweptShare: area === 0 ? 0 : swept / area,
			cutoffCount: cutoffs.filter((cutoff) => cutoff.year <= year).length
		});
	};
}
