import { readHistory, validateVolumeIntent, validateVolumeState } from './validation';
import { readStockSnapshot, readVolumeStock, readVolumeStockKey } from './stock';
import type { VolumePassport, VolumePassportRegister, VolumeTopology } from './volume-types';

export function createVolumePassport(passport: VolumePassport): VolumePassport {
	validateVolumeIntent(passport);
	validateVolumeState(passport);
	const { cells, vacancy, age, owner, foundation, provenance, remainingStock } = passport;
	return Object.freeze({
		...passport,
		cells: Object.freeze([...cells]),
		vacancy: Object.freeze({ ...vacancy }),
		age: Object.freeze({ ...age }),
		owner: Object.freeze({ ...owner }),
		foundation: Object.freeze({ ...foundation }),
		provenance: Object.freeze({ ...provenance, history: readHistory(provenance.history) }),
		...(remainingStock !== undefined && {
			remainingStock: readStockSnapshot(remainingStock, passport.volumeM3)
		})
	});
}

export function createVolumePassportRegister(
	passports: readonly VolumePassport[],
	topology?: VolumeTopology
): VolumePassportRegister {
	const entries = new Map<string, VolumePassport>();
	const sources = new Set<string>();
	for (const item of passports) {
		const passport = createVolumePassport(item);
		if (entries.has(passport.address))
			throw new RangeError(`Duplicate volume address ${passport.address}`);
		for (const lot of readVolumeStock(passport)) {
			const key = readVolumeStockKey(lot);
			if (sources.has(key)) throw new RangeError(`Duplicate volume stock origin ${key}`);
			sources.add(key);
		}
		entries.set(passport.address, passport);
	}
	return Object.freeze({
		version: 'volume-passports/1',
		volumes: Object.freeze(Object.fromEntries(entries)),
		...(topology && {
			topology: Object.freeze({
				faces: Object.freeze(topology.faces.map((face) => Object.freeze({ ...face }))),
				siteCells: Object.freeze([...topology.siteCells])
			})
		})
	});
}

export function readVolumePassport(register: VolumePassportRegister | undefined, address: string) {
	return register && Object.hasOwn(register.volumes, address)
		? register.volumes[address]
		: undefined;
}

export function readBuriedRemains(register: VolumePassportRegister, siteAddress: string) {
	return Object.values(register.volumes).filter(
		(record) =>
			record.datum === 'below' && record.use === 'remains' && record.siteAddress === siteAddress
	);
}

export function readVolumeHistory(passports: readonly VolumePassport[], event: string) {
	return [
		...passports.flatMap(({ address, provenance }) => [...provenance.history, address]),
		event
	];
}
