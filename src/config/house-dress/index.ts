import { joinSettings, settingValues } from '../setting';
import { profiles } from './profiles';
import { skin } from './skin';

/** Numeric house dress defaults, in meters, counts or dimensionless ratios. */
export const settings = joinSettings(skin, profiles);

/** Frozen defaults consumed by the dress kernels and style rows. */
export const defaults = settingValues(settings);
