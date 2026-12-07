import { createVolumePassportRegister, readVolumeRenewal, type VolumePassport } from './index';

export const exampleRemains = {
	address: 'wall',
	siteAddress: 'yard',
	cells: ['buried-cell'],
	datum: 'below',
	use: 'remains',
	vacancy: { vacant: true, ticks: 28 },
	damage: 0.6,
	age: { buildPhase: 1, ageTicks: 28 },
	owner: { ensembleId: 'old-town', ownerId: 'yard-owner' },
	foundation: { kind: 'buried-remains', bearingStratum: 'cultural', depthM: 1.2 },
	provenance: { material: 'reclaimed-masonry', history: ['original-wall'] },
	volumeM3: 5
} as const satisfies VolumePassport;

/** Rebuilds above a dated wall with a retained audit chain. */
export function buildVolumePassportExample() {
	return readVolumeRenewal(createVolumePassportRegister([exampleRemains]), 'wall', {
		address: 'workshop',
		siteAddress: 'yard',
		cells: ['yard-datum'],
		datum: 'above',
		owner: { ensembleId: 'new-town', ownerId: 'yard-owner' },
		use: 'workshop',
		volumeM3: 8
	});
}
