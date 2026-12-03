import { defaults, frameSpec, frameHosts } from '../../../config/architecture-study';
import type { createSupportedFrame } from '../../domain/structure';
import { projectHouse } from '../house-projection';
import { buildAsset } from '../../world/asset-registry';
import { box, studyStock } from './study-parts';

/** Fixed span and supporting roofs of the frame study in meters. */
export const frameStudy = {
	...frameSpec,
	groundAt: () => /* Exact arithmetic: the fixed ground is at the origin. */ 0
} satisfies Parameters<typeof createSupportedFrame>[0];

/** Draws the frame and mounts the specimen room to its first socket. */
export function projectFrameStudy(frame: ReturnType<typeof createSupportedFrame>) {
	if (frame.status !== 'supported') throw new Error(frame.reason);
	const room = buildAsset(
		'plug-in/room',
		{ kind: 'frame', id: frame.sockets[0].socket.id, frame },
		{},
		defaults.frameRoomSeed
	);
	const stock = studyStock(
		'roof-hosts',
		frameHosts.map(([id, center, size]) => box(id, center, size)),
		{ color: '--model-grey', finish: 'matte' }
	);
	return {
		drawables: [...stock, ...projectHouse(frame.object, 'full'), ...projectHouse(room, 'full')],
		measurements: [
			{ id: 'roof-hosts', label: 'Roof hosts', value: frameStudy.roofs.length },
			{
				id: 'terrain-bearings',
				label: 'Terrain bearings',
				value: frame.bearings.filter(({ support }) => support.kind === 'pier').length
			},
			{
				id: 'plug-in-rooms',
				label: 'Plug-in rooms',
				value: /* Exact arithmetic: this sheet mounts one plug-in room. */ 1
			}
		]
	};
}
