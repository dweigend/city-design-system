import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { accessDeckThicknessM } from '../../domain/movement-network';
import { cityMovementExample } from './example';
import { createCityMovement, createCityMovementSession } from './index';

test('an occupied dock midpoint blocks station access with the rail held fixed', () => {
	const { site, layout, columns, rail } = cityMovementExample();
	const input = { site, layout, columns, rail, occupied: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	const dock = required(
		initial.network.edges.find(({ kind }) => kind === 'station-dock'),
		'open dock'
	);
	const station = required(
		rail?.stations.find(({ id }) => 'dock/' + id === dock.id),
		'docked station'
	);
	const [, platformId] = dock.nodeIds;
	expect(initial.network.readRoute(station.approachId, platformId)?.edges.at(-1)?.id).toBe(dock.id);
	const [[x, y, z], [u, v]] = dock.points;
	const midpointX = (x + u) / 2;
	const midpointY = (y + v) / 2;
	const quarterM = 0.25;
	const edited = {
		...input,
		occupied: [
			{
				outline: [
					[midpointX - quarterM, midpointY - quarterM],
					[midpointX + quarterM, midpointY - quarterM],
					[midpointX + quarterM, midpointY + quarterM],
					[midpointX - quarterM, midpointY + quarterM]
				] as const,
				topM: z - accessDeckThicknessM / 2
			}
		]
	};
	const blocked = session.read(edited);
	const full = createCityMovement(edited);
	for (const { network } of [blocked, full]) {
		expect(network.edges.some(({ id }) => id === dock.id)).toBe(false);
		expect(network.readNode(platformId)).toBeUndefined();
		expect(network.readRoute(station.approachId, platformId)).toBeUndefined();
	}
	expect(blocked.recomputedLaneCount).toBe(0);
	expect(blocked.network.nodes).toEqual(full.network.nodes);
	expect(blocked.network.edges).toEqual(full.network.edges);
	expect(
		session.read(input).network.readRoute(station.approachId, platformId)?.edges.at(-1)?.id
	).toBe(dock.id);
}, 20_000);
