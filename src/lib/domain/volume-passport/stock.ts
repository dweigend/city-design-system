import { encodeKey } from '../../core/ref';
import { isAddress, readHistory, validateFoundation } from './validation';
import type { VolumePassport, VolumeStock } from './volume-types';

export function readVolumeStockKey({
	source,
	buildPhase
}: Pick<VolumeStock, 'source' | 'buildPhase'>) {
	return encodeKey([source, String(buildPhase)]);
}

export function readStockSnapshot(stock: readonly VolumeStock[], volumeM3: number) {
	if (!Array.isArray(stock)) throw new RangeError('Expected remaining stock lots');
	let total = 0;
	const keys = new Set<string>();
	const entries: readonly VolumeStock[] = stock;
	const snapshot = entries.map((lot) => {
		if (!isAddress(lot.source) || !isAddress(lot.material))
			throw new RangeError('Invalid stock lot identity');
		if (!Number.isFinite(lot.volumeM3) || lot.volumeM3 <= 0)
			throw new RangeError('Invalid stock volume');
		if (!Number.isSafeInteger(lot.buildPhase) || lot.buildPhase < 0)
			throw new RangeError('Invalid stock age');
		const key = readVolumeStockKey(lot);
		if (keys.has(key)) throw new RangeError('Duplicate stock lot identity');
		validateFoundation(lot.foundation);
		keys.add(key);
		total += lot.volumeM3;
		return Object.freeze({
			...lot,
			foundation: Object.freeze({ ...lot.foundation }),
			history: readHistory(lot.history)
		});
	});
	if (total - volumeM3 > Number.EPSILON * volumeM3 * stock.length)
		throw new RangeError('Stock exceeds the volume');
	return Object.freeze(snapshot);
}

export function readVolumeStock(passport: VolumePassport): readonly VolumeStock[] {
	const { address, provenance, volumeM3, foundation, age } = passport;
	return (
		passport.remainingStock ?? [
			{
				source: address,
				material: provenance.material,
				volumeM3,
				foundation,
				buildPhase: age.buildPhase,
				history: provenance.history
			}
		]
	);
}
