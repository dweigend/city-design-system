import type { Op } from '../../core/dataflow';
import {
	createMaterialLedger,
	createVolumePassportRegister,
	readVolumeMerge,
	readVolumeRenewal,
	type MaterialLedger,
	type RenewalSpec,
	type VolumeFace,
	type VolumePassport,
	type VolumePassportRegister
} from '../../domain/volume-passport';
import type { StructureSite } from '../architecture-structure';
import {
	createModuleVolumeRegister,
	readOccupiedSharedFaces,
	readOccupiedVolumes,
	type OccupiedVolumeUses,
	type ModuleVolumeRegister
} from '../subsurface-site';
type MergeSpec = Readonly<{
	sources: readonly [string, string];
	target: Parameters<typeof readVolumeMerge>[3];
}>;
type PassportParams = Readonly<{
	version: 'volume-passports/1';
	volumes?: readonly VolumePassport[];
	occupied?: Readonly<{ siteAddress: string; uses?: OccupiedVolumeUses }>;
	faces?: readonly VolumeFace[];
	merges?: readonly MergeSpec[];
	renewals?: readonly Readonly<{ source: string; target: RenewalSpec }>[];
}>;
type PassportInputs = Readonly<{
	passports?: VolumePassportRegister;
	ledger?: MaterialLedger;
	structure?: StructureSite;
	modules?: ModuleVolumeRegister;
}>;

function readGraphOccupancy({ structure, modules }: PassportInputs, params: PassportParams) {
	if (!params.occupied) return;
	if (!structure) throw new RangeError('Connect occupied cells to derive volume passports');
	const { siteAddress, uses } = params.occupied;
	return readOccupiedVolumes(
		{ ...structure.site, passport: modules ?? structure.site.passport },
		structure.occupancy,
		siteAddress,
		uses
	);
}

function readInitialVolumes(
	input: PassportInputs,
	authored: readonly VolumePassport[],
	derived: readonly VolumePassport[]
) {
	const records = new Map(Object.entries(input.modules?.volumes?.volumes ?? {}));
	for (const record of Object.values(input.passports?.volumes ?? {}))
		records.set(record.address, record);
	return createVolumePassportRegister([...records.values(), ...derived, ...authored]);
}

function readMerges(
	initial: VolumePassportRegister,
	faces: readonly VolumeFace[],
	proposals: readonly MergeSpec[]
) {
	let register = initial;
	const redirects = new Map<string, string>();
	const merges = proposals.map(({ sources, target }) => {
		if (redirects.has(target.address))
			throw new RangeError('Merge cannot reuse a retired volume address');
		const outcome = readVolumeMerge(register, faces, sources, target);
		for (const [source, id] of Object.entries(outcome.rebound)) redirects.set(source, id);
		register = outcome.register;
		return {
			address: outcome.combined.address,
			rebound: outcome.rebound,
			orientation: outcome.orientation
		};
	});
	return { register, merges, redirects: Object.fromEntries(redirects) };
}

function readRenewals(
	initial: VolumePassportRegister,
	proposals: NonNullable<PassportParams['renewals']>
) {
	let register = initial;
	const renewed = proposals.map(({ source, target }) => {
		const outcome = readVolumeRenewal(register, source, target);
		register = outcome.register;
		return outcome.renewed;
	});
	return { register, renewed };
}

function readInheritedCells(input: PassportInputs) {
	const cells = new Set<string>([
		...(input.structure?.site.space.cells.map(({ id }) => id) ?? []),
		...(input.passports?.topology?.siteCells ?? []),
		...(input.modules?.siteCells ?? [])
	]);
	return cells.size ? [...cells] : undefined;
}

function readGraphFaces(
	input: PassportInputs,
	authored: readonly VolumeFace[] = [],
	occupied: ReturnType<typeof readGraphOccupancy>,
	siteCells: readonly string[] = []
) {
	const structure = input.structure;
	const inherited = [...(input.passports?.topology?.faces ?? []), ...(input.modules?.faces ?? [])];
	const siteFaces =
		occupied?.faces ??
		(structure ? readOccupiedSharedFaces(structure.site.space, structure.occupancy) : inherited);
	const knownCells = new Set(siteCells);
	const extra = structure ? [...inherited, ...authored] : authored;
	return [...siteFaces, ...extra.filter(({ a, b }) => !knownCells.has(a) && !knownCells.has(b))];
}

function readGraphVolumes(input: PassportInputs, params: PassportParams) {
	const occupied = readGraphOccupancy(input, params);
	const siteCells = readInheritedCells(input);
	return {
		initial: readInitialVolumes(input, params.volumes ?? [], occupied?.volumes ?? []),
		faces: readGraphFaces(input, params.faces, occupied, siteCells),
		bindings: occupied?.modules ?? input.modules,
		siteCells
	};
}

function readPassports(input: PassportInputs, params: PassportParams) {
	if (params?.version !== 'volume-passports/1')
		throw new RangeError('Expected volume-passports/1 parameters');
	const { initial, faces, bindings, siteCells } = readGraphVolumes(input, params);
	const merged = readMerges(initial, faces, params.merges ?? []);
	const { register: next, renewed } = readRenewals(merged.register, params.renewals ?? []);
	const topology = siteCells ? { faces, siteCells } : next.topology;
	const register = topology
		? createVolumePassportRegister(Object.values(next.volumes), topology)
		: next;
	return {
		passports: register,
		modules: bindings && {
			...createModuleVolumeRegister(bindings, register, merged.redirects),
			faces,
			...(siteCells && { siteCells })
		},
		ledger: input.ledger ?? createMaterialLedger(),
		history: { merges: merged.merges, renewed }
	};
}

export const volumePassportOp = {
	id: 'volume-passport' as const,
	version: '1',
	ports: {
		inputs: ['passports', 'ledger', 'structure', 'modules'],
		outputs: ['passports', 'ledger', 'history', 'modules']
	},
	portSpecs: {
		inputs: [
			{ name: 'passports', kind: 'volume-passports', optional: true },
			{ name: 'structure', kind: 'structure-site', optional: true },
			{ name: 'modules', kind: 'module-passports', optional: true },
			{ name: 'ledger', kind: 'material-ledger', optional: true }
		],
		outputs: [
			{ name: 'passports', kind: 'volume-passports' },
			{ name: 'ledger', kind: 'material-ledger' },
			{ name: 'history', kind: 'volume-history' },
			{ name: 'modules', kind: 'module-passports', optional: true }
		]
	},
	run: (input, params) => ({ ok: true, value: readPassports(input, params) })
} satisfies Op<PassportInputs, ReturnType<typeof readPassports>, PassportParams>;
