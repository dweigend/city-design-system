import {
	createEditedScene,
	createSceneDocument,
	partKinds,
	houseRoles,
	skipReasons
} from './index';

/** Lists the vocabulary and creates a scene with one courtyard house. */
export function example() {
	const kinds = partKinds.map(({ kind, phase, types }) => ({ kind, phase, types: [...types] }));
	const scene = createEditedScene(createSceneDocument({ seed: 7 }), {
		action: 'add-house',
		source: { typology: 'courtyard', style: 'memphis' }
	});
	return { kinds, roles: [...houseRoles], skipReasons: [...skipReasons], scene };
}
