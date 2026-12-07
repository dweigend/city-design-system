import { buildAsset } from '../../world/asset-registry';
import { createSupportedFrame } from '../../domain/structure';
import {
	buildHouse,
	createEditedScene,
	createHouseBuildContext,
	createSceneDocument
} from '../../world/house';
import { projectHouseBuild } from './build';

/** Draws a fixed Memphis courtyard house with its frame and dress. */
export function example() {
	const scene = createEditedScene(createSceneDocument({ seed: 11 }), {
		action: 'add-house',
		source: { typology: 'courtyard', style: 'memphis', structure: 'frame' }
	});
	const [{ id, style, seed, slots }] = scene.houses;
	const build = buildHouse(scene.houses[0], createHouseBuildContext(scene, id));
	return projectHouseBuild(build, { id, style, seed, slots });
}

/** Projects a supported frame and its registered room through the house surface path. */
export function frameRoomExample() {
	const frame = createSupportedFrame({
		id: 'frame-room',
		start: [0, 0],
		end: [8, 0],
		widthM: 4,
		deckZ: 5,
		groundAt: () => 0
	});
	if (frame.status === 'rejected') throw new Error(frame.reason);
	const [{ socket }] = frame.sockets;
	const room = buildAsset('plug-in/room', { kind: 'frame', id: socket.id, frame }, {}, 1);
	return { frame: frame.object, room };
}
