import { createBlockInputs, defineParams } from '../../core/params';

const { height, width, complexity } = createBlockInputs();

/** Court-house occupancy controls. The published keys and numeric settings preserve saved placements. */
export const houseInputSchema = defineParams({
	height: { ...height, label: 'Nominal height' },
	width: { ...width, label: 'Frontage reach' },
	complexity
});
