import { expect, test } from 'bun:test';
import { createVolumePassportRegister, type VolumePassport } from '../../domain/volume-passport';
import { readModulePassport } from '../../domain/module-body';
import {
	createModuleVolumeRegister,
	readModuleVolumePassports,
	type ModuleVolumeRegister
} from './index';

test('volume attachments coexist with original service and metadata passports', () => {
	const volume: VolumePassport = {
		address: 'base',
		siteAddress: 'parcel',
		cells: ['base-cell'],
		datum: 'below',
		use: 'storage',
		vacancy: { vacant: false, ticks: 0 },
		damage: 0,
		age: { buildPhase: 1, ageTicks: 0 },
		owner: { ensembleId: 'row', ownerId: 'house' },
		foundation: { kind: 'basement', bearingStratum: 'sand-gravel', depthM: 3 },
		provenance: { material: 'masonry', history: [] },
		volumeM3: 10
	};
	const passport: ModuleVolumeRegister = {
		version: 'module-passports/1',
		bodies: { house: { metadata: { scale: 'house' }, volumeAddresses: ['base'] } },
		volumes: createVolumePassportRegister([volume])
	};
	expect(readModulePassport({ passport }, 'house')?.metadata).toEqual({ scale: 'house' });
	expect(readModuleVolumePassports({ passport }, 'house')).toEqual([volume]);
	const updated = createModuleVolumeRegister(
		passport,
		createVolumePassportRegister([{ ...volume, address: 'combined' }]),
		{
			base: 'combined'
		}
	);
	expect(updated.version).toBe('module-passports/1');
	expect(readModuleVolumePassports({ passport: updated }, 'house')[0].address).toBe('combined');
	expect(readModulePassport({ passport }, 'house')?.volumeAddresses).toEqual(['base']);
	expect(
		readModuleVolumePassports({ passport: { version: 'module-passports/1', bodies: {} } }, 'house')
	).toEqual([]);
});
