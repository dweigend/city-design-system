import { getContext, setContext } from 'svelte';
import type { StageInstance } from '$lib/scene/stage';

const key = Symbol('part-preview');

type SetPartTransform = StageInstance['setPartTransform'];
type PartPreview = { set?: SetPartTransform; onAfterShow?: () => void };

/** Connects a page's preview controls to the stage it renders through its view shell. */
export function providePartPreview() {
	return setContext<PartPreview>(key, {});
}

export function readPartPreview() {
	return getContext<PartPreview | undefined>(key);
}
