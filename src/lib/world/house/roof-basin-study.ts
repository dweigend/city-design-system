import { encodeKey } from '../../core/ref';
import type { ModulePassport } from '../../domain/module-body';

export const storageId = 'roof-retention';

/** Returns the authored th-23 roof basin passport, including both water ports. */
export function createRoofBasinStudyPassport(): ModulePassport {
	const flow = { value: 3, unit: 'm³/h' } as const;
	return {
		infrastructure: {
			ports: [
				{
					id: 'runoff',
					socket: encodeKey(['side', '3']),
					service: 'water',
					direction: 'in',
					capacity: flow
				},
				{
					id: 'drain',
					socket: encodeKey(['side', '1']),
					service: 'water',
					direction: 'out',
					capacity: flow
				}
			],
			storage: [
				{
					id: storageId,
					kind: 'basin',
					capacity: 9,
					unit: 'm³',
					ports: ['runoff', 'drain'],
					depthM: 0.6
				}
			]
		}
	};
}
