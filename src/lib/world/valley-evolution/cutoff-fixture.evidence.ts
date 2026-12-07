import type { Valley as ValleyData } from '../../domain/valley';
import { createValleyEvolution } from './index';

export function oxbowFixture(valley: ValleyData, endYear: number) {
	const xy = [-400, 0, 300, 0, 300, 200, 0, 200, 0, 100, -80, 160, -160, 220, -240, 280];
	const stations = Array.from({ length: xy.length / 2 }, (_, index) => ({
		xy: [xy[2 * index], xy[2 * index + 1]] as const,
		width: 90,
		depth: 2,
		water: 1,
		discharge: 30
	}));
	const fixture: ValleyData = {
		...valley,
		course: { xy, wetWidth: 90, bankfullWidth: 100, bearing: 0 },
		reaches: [{ id: 1, trunk: true, downstream: null, stations }],
		lakes: [],
		sampleTerrain: () => ({ height: 2, water: 1, bank: 160, waterKind: null, lakeId: null })
	};
	return createValleyEvolution({
		valley: fixture,
		endYear,
		mobility: 0,
		window: { origin: [0, 0], bearing: 0, length: 1200, width: 800 }
	});
}
