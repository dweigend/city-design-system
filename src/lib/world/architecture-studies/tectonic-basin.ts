import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import { readBasinDimensions, type ModulePassport } from '../../domain/module-body';
import { body, east, half, hollow, side, west, ground } from './tectonic-parts';

const retention = 'roof-retention';

export function roofWaterPassport(capacity: number): ModulePassport {
	const capacityRating = { value: defaults.waterFlowM3h, unit: 'm³/h' } as const;
	return {
		infrastructure: {
			ports: [
				{
					id: 'runoff',
					socket: side(west),
					service: 'water',
					direction: 'in',
					capacity: capacityRating
				},
				{
					id: 'drain',
					socket: side(east),
					service: 'water',
					direction: 'out',
					capacity: capacityRating
				}
			],
			storage: [
				{
					id: retention,
					kind: 'basin',
					capacity,
					unit: 'm³',
					ports: ['runoff', 'drain'],
					depthM: defaults.basinDepthM
				}
			]
		}
	};
}

export function roofBasin(passport: ModulePassport, storage: string, topM: number) {
	const { widthM, depthM } = readBasinDimensions(passport, storage);
	const lining = defaults.basinLiningM;
	const radius = widthM * half;
	const extent = widthM + lining + lining;
	const rim: readonly Vec2[] = [
		[-radius, -radius],
		[radius, -radius],
		[radius, radius],
		[-radius, radius]
	];
	const host = body(
		'roof-basin-house',
		[-extent * half, -extent * half, ground],
		[extent, extent, topM],
		{ passport }
	);
	return [
		host,
		hollow(storage, {
			body: host.params.body,
			kind: 'recess',
			cut: {
				mode: 'sink',
				face: 'top',
				depthM,
				marginM: lining,
				rimM: rim.map(([x, y]): Vec3 => [x, y, topM])
			}
		})
	];
}

export const defaultRoofStorage = retention;
