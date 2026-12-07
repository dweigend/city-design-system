import {
	buildHouse,
	createHouseBuildContext,
	readHouse,
	createEditedScene,
	createSceneDocument,
	partKinds,
	houseRoles,
	skipReasons
} from './index';

/** Lists the vocabulary and builds a courtyard house with the public pipeline. */
export function example() {
	const kinds = partKinds.map(({ kind, phase, types }) => ({ kind, phase, types: [...types] }));
	const scene = createEditedScene(createSceneDocument({ seed: 7 }), {
		action: 'add-house',
		source: { typology: 'courtyard', style: 'memphis' }
	});
	const house = scene.houses[0];
	const context = createHouseBuildContext(scene, house.id);
	const result = readHouse(buildHouse(house, context));
	return { result, kinds, roles: [...houseRoles], skipReasons: [...skipReasons], scene };
}
