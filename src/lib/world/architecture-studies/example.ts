import { buildTestHouse, buildThreeScale, readFrameStudy, tectonicScales } from './index';

export function architectureStudyExample() {
	return readFrameStudy(3, { rule: 'individual' });
}

export function tectonicStudyExample() {
	const seed = 7;
	return {
		scales: tectonicScales.map((scale) => buildThreeScale(seed, { scale })),
		nesting: buildTestHouse(seed, { id: 'th-15' }),
		basin: buildTestHouse(seed, { id: 'th-23' })
	};
}
