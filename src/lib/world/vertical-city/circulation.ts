import type { OccupiedSpace } from './occupied-space';

export function built({ bands }: OccupiedSpace, cellId: string, band: number): boolean {
	const run = bands.get(cellId);
	return run !== undefined && run.fromStorey <= band && band < run.toStorey;
}
