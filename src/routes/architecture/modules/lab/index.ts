import type { LabScene } from './kit';
import { th11, th11Variants } from './th-11';
import { th14, th14Variants } from './th-14';
import { th26, th26Variants } from './th-26';
import { rotTh03, rotTh03Variants } from '../specimens/lab/ROT-th-03';

/** Route-local evolution lab for the test houses (#186): `?lab=th-14` shows the best version,
 * `?lab=th-14-v2a` one variant of a round. */
const houses = {
	'th-14': [th14, th14Variants],
	'th-26': [th26, th26Variants],
	'th-11': [th11, th11Variants],
	'ROT-th-03': [rotTh03, rotTh03Variants]
} as const;

/** Name of the variant each house's plain id shows. */
const best: Record<keyof typeof houses, string> = {
	'th-14': 'v4a',
	'th-26': 'v4a',
	'th-11': 'v4a',
	'ROT-th-03': 'm4-r3'
};

export function readLab(id: string | null): LabScene | undefined {
	if (!id) return undefined;
	for (const [house, [build, variants]] of Object.entries(houses) as [
		keyof typeof houses,
		(typeof houses)[keyof typeof houses]
	][]) {
		if (id === house) return (build as (p: object, id: string) => LabScene)(variants[best[house]] ?? {}, id);
		const variant = id.startsWith(`${house}-`) ? id.slice(house.length + 1) : undefined;
		if (variant && variant in variants)
			return (build as (p: object, id: string) => LabScene)(
				(variants as Record<string, object>)[variant],
				id
			);
	}
	return undefined;
}
