import { readAlluvialContacts } from '../../domain/floodplain';
import { sedimentSlots, type createSedimentProfile, type Valley } from '../../domain/valley';

type SedimentProfile = ReturnType<typeof createSedimentProfile>;

/** Sediment slots in order from old bedrock to the surface. */
export const evolutionSedimentSlots = Object.freeze([
	...sedimentSlots.slice(0, -1),
	'alluvium',
	'humus'
]);

export type ValleyEvolutionYear = Valley &
	Readonly<{
		/** Absolute, ordered sediment contacts in meters at the supplied cut base. */
		readColumn(x: number, y: number, bottom: number, minimumDepth: number): readonly number[];
	}>;

type ReadStrata = (x: number, y: number) => { height: number; cut?: number; age: number };

export function createColumnReader(sediments: SedimentProfile, readStrata: ReadStrata) {
	return (x: number, y: number, bottom: number, minimumDepth: number) => {
		if (!Number.isFinite(bottom) || !Number.isFinite(minimumDepth) || minimumDepth <= 0)
			throw new RangeError('invalid-evolution-section');
		const { height, cut, age } = readStrata(x, y);
		if (bottom > height) throw new RangeError('invalid-evolution-section');
		const top = height;
		const contacts = sediments(x, y, Math.max(minimumDepth, top - bottom), minimumDepth).map((z) =>
			Math.min(top, z + bottom)
		) as [number, number, number];
		if (cut === undefined) return Object.freeze([...contacts, contacts[2]]);
		return Object.freeze(readAlluvialContacts(contacts, Math.max(bottom, cut), top, age));
	};
}
