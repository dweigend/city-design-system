import type { VolumePassport, VolumeUse, VolumeFoundation } from './volume-types';

const volumeUses: ReadonlySet<VolumeUse> = new Set([
	'residential',
	'workshop',
	'civic',
	'storage',
	'cistern',
	'utility',
	'vacant',
	'remains'
]);
const foundationKinds: ReadonlySet<VolumeFoundation['kind']> = new Set([
	'shallow',
	'pile',
	'basement',
	'root-core',
	'buried-remains'
]);

export function isAddress(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export function validateFoundation(foundation: VolumeFoundation) {
	if (!foundation || !foundationKinds.has(foundation.kind) || !isAddress(foundation.bearingStratum))
		throw new RangeError('Invalid foundation kind or stratum');
	if (!Number.isFinite(foundation.depthM) || foundation.depthM < 0)
		throw new RangeError('Invalid foundation depth');
}

export function validateVacancy(vacancy: VolumePassport['vacancy']) {
	if (!vacancy || typeof vacancy.vacant !== 'boolean')
		throw new RangeError('Invalid volume vacancy flag');
	if (!Number.isSafeInteger(vacancy.ticks) || vacancy.ticks < 0)
		throw new RangeError('Invalid volume vacancy time');
}

type VolumeIntent = Pick<
	VolumePassport,
	'address' | 'siteAddress' | 'cells' | 'datum' | 'use' | 'owner' | 'volumeM3'
>;

export function validateVolumeIntent({
	address,
	siteAddress,
	cells,
	datum,
	use,
	owner,
	volumeM3
}: VolumeIntent) {
	if ((datum !== 'above' && datum !== 'below') || !volumeUses.has(use))
		throw new RangeError('Invalid volume datum or use');
	if (!Number.isFinite(volumeM3) || volumeM3 <= 0) throw new RangeError('Invalid volume');
	if (![address, siteAddress, owner?.ensembleId, owner?.ownerId].every(isAddress))
		throw new RangeError('Volume passport requires stable addresses and ownership');
	validateCells(cells);
}

function validateCells(cells: readonly string[]) {
	if (
		!Array.isArray(cells) ||
		!cells.length ||
		new Set(cells).size !== cells.length ||
		!cells.every(isAddress)
	)
		throw new RangeError('Volume passport requires distinct cell addresses');
}

export function validateVolumeState({
	damage,
	vacancy,
	age,
	foundation,
	provenance
}: VolumePassport) {
	validateVacancy(vacancy);
	validateFoundation(foundation);
	if (!Number.isFinite(damage) || damage < 0 || damage > 1)
		throw new RangeError('Volume damage must be in [0, 1]');
	if (!age || ![age.buildPhase, age.ageTicks].every((n) => Number.isSafeInteger(n) && n >= 0))
		throw new RangeError('Invalid volume age');
	if (
		!isAddress(provenance?.material) ||
		(provenance.reclaimedFrom !== undefined && !isAddress(provenance.reclaimedFrom))
	)
		throw new RangeError('Invalid material provenance');
}

export function readHistory(history: readonly string[]) {
	if (!Array.isArray(history) || !history.every(isAddress))
		throw new RangeError('Invalid volume provenance history');
	return Object.freeze([...history]);
}
