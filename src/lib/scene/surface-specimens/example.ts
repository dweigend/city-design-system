import { createSampleBoard, readPlateEntries } from './index';

/** Three plates of stripe laminate at different levels of detail. */
export function example() {
	return createSampleBoard(readPlateEntries(true, { show: ['stripe'] }));
}
