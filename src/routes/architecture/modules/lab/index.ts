import type { LabScene } from './kit';
import { readAirLab } from '../specimens/lab/AIR';
import { th11, th11Variants } from './th-11';
import { th14, th14Variants } from './th-14';
import { th26, th26Variants } from './th-26';
import { th10, th10Variants } from './th-10';
import { th13, th13Variants } from './th-13';
import { th17, th17Variants } from './th-17';
import { th07, th07Variants } from './th-07';
import { th08, th08Variants } from './th-08';
import { th01, th01Variants } from './th-01';

/** Route-local evolution lab for the test houses (#186): `?lab=th-14` shows the best version,
 * `?lab=th-14-v2a` one variant of a round. */
const houses = {
	'th-14': [th14, th14Variants],
	'th-26': [th26, th26Variants],
	'th-11': [th11, th11Variants],
	'th-10': [th10, th10Variants],
	'th-13': [th13, th13Variants],
	'th-17': [th17, th17Variants],
	'th-07': [th07, th07Variants],
	'th-08': [th08, th08Variants],
	'th-01': [th01, th01Variants]
} as const;

/** Name of the variant each house's plain id shows. */
const best: Record<keyof typeof houses, string> = {
	'th-14': 'v4a',
	'th-26': 'v4a',
	'th-11': 'v4a',
	'th-10': 'v4c',
	'th-13': 'v4a',
	'th-17': 'v4b',
	'th-07': 'v4a',
	'th-08': 'v4a',
	'th-01': 'v4a'
};

export function readLab(id: string | null): LabScene | undefined {
	if (!id) return undefined;
	if (id.startsWith('air-')) return readAirLab(id);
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
