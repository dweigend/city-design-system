import type { Drawable } from '$lib/scene/surface';
import type { foundCity } from './growth-example';

export type CityGrowthInput = NonNullable<Parameters<typeof foundCity>[0]>;

export type GrowthFrame = Readonly<{
	year: number;
	holdings: number;
	eventCount: number;
}>;

export type GrowthReply =
	| {
			kind: 'batch';
			frames: readonly GrowthFrame[];
			parts: readonly Drawable[];
			changes: Int32Array<ArrayBuffer>;
			done: boolean;
	  }
	| { kind: 'error' };
