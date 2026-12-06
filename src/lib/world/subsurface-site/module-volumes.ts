import {
	readModulePassport,
	type ModulePassportRegister,
	type ModuleSite
} from '../../domain/module-body';
import {
	readVolumePassport,
	type VolumeFace,
	type VolumePassportRegister
} from '../../domain/volume-passport';

export type ModuleVolumeRegister = ModulePassportRegister<VolumePassportRegister> &
	Readonly<{ faces?: readonly VolumeFace[]; siteCells?: readonly string[] }>;

export function readModuleVolumePassports(site: Pick<ModuleSite, 'passport'>, body: string) {
	const register = site.passport as Partial<ModuleVolumeRegister> | undefined;
	const volumes = register?.volumes;
	if (volumes?.version !== 'volume-passports/1') return [];
	return (readModulePassport(site, body)?.volumeAddresses ?? []).flatMap((address) => {
		const record = readVolumePassport(volumes, address);
		return record ? [record] : [];
	});
}

function resolveAddress(address: string, rebound: Readonly<Record<string, string>>) {
	const visited = new Set<string>();
	let next = address;
	while (Object.hasOwn(rebound, next)) {
		if (visited.has(next)) throw new RangeError('Cyclic volume binding');
		visited.add(next);
		next = rebound[next];
	}
	return next;
}

export function createModuleVolumeRegister(
	register: ModulePassportRegister,
	volumes: VolumePassportRegister,
	rebound: Readonly<Record<string, string>> = {}
): ModuleVolumeRegister {
	const bodies = Object.fromEntries(
		Object.entries(register.bodies).map(([id, passport]) => {
			const addresses = passport.volumeAddresses;
			if (!addresses) return [id, passport] as const;
			const volumeAddresses = [
				...new Set(addresses.map((address) => resolveAddress(address, rebound)))
			];
			return [id, { ...passport, volumeAddresses }] as const;
		})
	);
	return { ...register, bodies, volumes };
}
