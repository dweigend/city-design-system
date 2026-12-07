import type { StudyFixture } from './test-house-parts-example';
import type { HouseDocument } from './contract';
import { createHouseDocument } from './documents';
import { createEditedHouse } from './edits';
import { testHouseFootprint, testHouseStudies } from './test-house-studies-example';

/** Returns fresh study documents in tectonic sheet order, with stable seeds and user part IDs. */
export function listTestHouseFixtures(): (Pick<StudyFixture, 'waterPassport'> & {
	id: string;
	document: HouseDocument;
})[] {
	return Object.entries(testHouseStudies).map(([id, { settings, parts, waterPassport }]) => ({
		id,
		...(waterPassport && { waterPassport }),
		document: parts.reduce(
			(document, part) => createEditedHouse(document, { action: 'add-part', part }),
			createHouseDocument({
				seed: /* Exact arithmetic: fixed tectonic study seed. */ 7,
				settings: { ...settings, site: { kind: 'polygon', footprint: testHouseFootprint } }
			})
		)
	}));
}
