import type { View } from '$lib/scene/stage';

/** The same symbols identify the two camera projections throughout the book. */
export const viewIcons = { iso: 'box', plan: 'square' } as const satisfies Record<View, string>;

export const viewItems = [
	{ value: 'iso', label: 'Iso', icon: viewIcons.iso },
	{ value: 'plan', label: 'Plan', icon: viewIcons.plan }
] as const;
