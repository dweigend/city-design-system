import { Random } from '../../core/random';
import { runBodyPhase } from './body-phase';
import {
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	createTypologyPart,
	type PartSpec,
	type TypologyPart
} from './index';

export function buildBodies(
	typologyParts: readonly TypologyPart[],
	userParts: readonly PartSpec[] = []
) {
	const house = userParts.reduce(
		(document, part) => createEditedHouse(document, { action: 'add-part', part }),
		createHouseDocument()
	);
	const context = createHouseBuildContext(
		{
			version: 'scene/1',
			seed: /* Exact arithmetic: fixed test seed. */ 1,
			highestHouseNumber: /* Exact arithmetic: one fixture house. */ 1,
			houses: [house]
		},
		house.id
	);
	return {
		...runBodyPhase(house, context, typologyParts, Random.create({ seed: house.seed })),
		context
	};
}

export const wing = (east: number) =>
	createTypologyPart('mass', {
		type: 'box',
		role: 'wing',
		width: /* Exact arithmetic: fixed test wing width in metres. */ 4,
		stories: /* Exact arithmetic: the fixture has two stories. */ 2,
		offsetM: /* Exact arithmetic: align the fixture on the east axis. */ [east, 0]
	});
