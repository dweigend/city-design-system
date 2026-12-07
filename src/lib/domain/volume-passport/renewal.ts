import {
	createVolumePassport,
	createVolumePassportRegister,
	readBuriedRemains,
	readVolumeHistory,
	readVolumePassport
} from './passports';
import { readVolumeStock } from './stock';
import { validateVolumeIntent } from './validation';
import type { VolumeFace, VolumePassport, VolumePassportRegister } from './volume-types';

function requireVacantPair(register: VolumePassportRegister, sources: readonly [string, string]) {
	if (!Array.isArray(sources) || sources.length !== 2)
		throw new RangeError('Expected exactly two source volume addresses');
	const pair: readonly [string, string] = sources;
	const [a, b] = pair.map((address) => readVolumePassport(register, address));
	if (!a || !b || a === b || !a.vacancy.vacant || !b.vacancy.vacant)
		throw new RangeError('Merge requires two vacant volumes');
	return [a, b] as const;
}

export function readVolumeMerge(
	register: VolumePassportRegister,
	faces: readonly VolumeFace[],
	sources: readonly [string, string],
	target: Readonly<
		Pick<VolumePassport, 'address' | 'owner' | 'siteAddress'> &
			Partial<Pick<VolumePassport, 'datum'>>
	>
) {
	const [a, b] = requireVacantPair(register, sources);
	if (readVolumePassport(register, target.address))
		throw new RangeError('Merge requires a free volume address');
	if (faces.some(({ orientation }) => orientation !== 'horizontal' && orientation !== 'vertical'))
		throw new RangeError('Invalid shared face orientation');
	const first = new Set(a.cells);
	const second = new Set(b.cells);
	if (b.cells.some((cell) => first.has(cell))) throw new RangeError('Merge volumes overlap');
	const face = faces.find(
		({ a, b }) => (first.has(a) && second.has(b)) || (first.has(b) && second.has(a))
	);
	if (!face) throw new RangeError('Merge volumes must share an addressed face');
	const remaining = Object.values(register.volumes).filter(
		(volume) => volume !== a && volume !== b
	);
	const volumeM3 = a.volumeM3 + b.volumeM3;
	const foundation = a.foundation.depthM >= b.foundation.depthM ? a.foundation : b.foundation;
	const material =
		a.provenance.material === b.provenance.material ? a.provenance.material : 'mixed';
	const combined = createVolumePassport({
		...a,
		...target,
		datum: target.datum ?? (a.datum === b.datum ? a.datum : 'above'),
		cells: [...a.cells, ...b.cells],
		use: 'vacant',
		volumeM3,
		remainingStock: [...readVolumeStock(a), ...readVolumeStock(b)],
		damage: (a.damage * a.volumeM3 + b.damage * b.volumeM3) / volumeM3,
		vacancy: { vacant: true, ticks: Math.min(a.vacancy.ticks, b.vacancy.ticks) },
		age: {
			buildPhase: Math.max(a.age.buildPhase, b.age.buildPhase),
			ageTicks: Math.max(a.age.ageTicks, b.age.ageTicks)
		},
		foundation,
		provenance: { material, history: readVolumeHistory([a, b], `merge:${face.orientation}`) }
	});
	return {
		register: createVolumePassportRegister([...remaining, combined], register.topology),
		combined,
		rebound: Object.freeze(
			Object.fromEntries(sources.map((address) => [address, combined.address]))
		),
		orientation: face.orientation
	};
}

export type RenewalSpec = Readonly<
	Pick<VolumePassport, 'address' | 'siteAddress' | 'cells' | 'datum' | 'owner' | 'use' | 'volumeM3'>
>;

const newState = /* Exact arithmetic: a new volume has no age, damage or vacancy time. */ 0;

export function readVolumeRenewal(
	register: VolumePassportRegister,
	source: string,
	target: RenewalSpec
) {
	validateVolumeIntent(target);
	const buried = readBuriedRemains(register, target.siteAddress).find(
		({ address }) => source === address
	);
	if (!buried || source === target.address || readVolumePassport(register, target.address))
		throw new RangeError(
			'Renewal requires buried remains on the same site and a free volume address'
		);
	const renewed = createVolumePassport({
		...buried,
		...target,
		remainingStock: [],
		damage: newState,
		vacancy: { vacant: target.use === 'vacant', ticks: newState },
		age: { buildPhase: buried.age.buildPhase + 1, ageTicks: newState },
		provenance: {
			material: buried.provenance.material,
			reclaimedFrom: buried.address,
			history: readVolumeHistory([buried], `renew:${target.address}`)
		}
	});
	return {
		renewed,
		register: createVolumePassportRegister(
			[...Object.values(register.volumes), renewed],
			register.topology
		)
	};
}
