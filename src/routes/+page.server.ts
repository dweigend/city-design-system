import { chapters } from './chapters';

/** Deliver the chapter leads without loading their demos. */
export function load() {
	return { leads: Object.fromEntries(chapters.map(({ slug, lead }) => [slug, lead])) };
}
