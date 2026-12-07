import { Valley } from '../../domain/valley';
import { createValleyEvolution } from './index';

export function example() {
	const valley = Valley.create({ seed: 1201 });
	const evolution = createValleyEvolution({ valley, endYear: 50 });
	return evolution.readReadings(50);
}
