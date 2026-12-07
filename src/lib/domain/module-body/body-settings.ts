import { defaults as bodySettings } from '../../../config/module-body';

/** Physical thresholds for flush contacts and deliberate offsets between body faces. */
export const bodyAlignment = {
	positionToleranceM: bodySettings.positionToleranceM,
	readableOffsetM: bodySettings.readableOffsetM
} as const;

function insertRange([min, initial, max]: readonly number[]) {
	return { min, max, default: initial, step: bodySettings.insertEditStepM };
}

/** Editable insertion depth and per-side clearance ranges in metres. */
export const bodyInsertRanges = {
	depthM: insertRange(bodySettings.insertDepthRangeM),
	clearanceM: insertRange(bodySettings.insertClearanceRangeM)
};
