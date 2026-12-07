import { defaults } from '../../../config/organic-growth';
import {
	createVolumePassport,
	createVolumePassportRegister,
	readMaterialLotKey,
	readVolumeStock,
	readVolumeStockKey,
	readVolumePassport,
	validateVolumeIntent,
	type MaterialLedger,
	type VolumePassportRegister,
	type RenewalSpec,
	type VolumeStock
} from '../../domain/volume-passport';
import { readBankExchange, readPulseReserve } from './drivers';

export type DigestTask = Readonly<{ address: string }> &
	(
		| Readonly<{ kind: 'reclaim'; source: string }>
		| Readonly<{ kind: 'fruit'; target: RenewalSpec; material: string; nutrientKg: number }>
	);

export type DigestState = Readonly<{ register: VolumePassportRegister; ledger: MaterialLedger }>;

function readDigestDeposit(
	task: Extract<DigestTask, { kind: 'reclaim' }>,
	state: DigestState
): DigestState {
	const record = readVolumePassport(state.register, task.source);
	if (!record) return state;
	if (
		!record.vacancy.vacant &&
		record.damage < defaults.organicDamageThreshold &&
		record.use !== 'remains'
	)
		return state;
	const deposited = new Set(state.ledger.lots.map(readMaterialLotKey));
	const remainingStock = readVolumeStock(record).filter(
		(lot) => !deposited.has(readVolumeStockKey(lot))
	);
	const materialM3 = remainingStock.reduce((sum, lot) => sum + lot.volumeM3, 0);
	if (materialM3 === 0) return state;
	const exchange = readBankExchange(state.ledger, {
		kind: 'deposit',
		passport: { ...record, remainingStock },
		materialM3,
		nutrientKg: materialM3 * defaults.organicNutrientYield
	});
	if (!exchange) return state;
	const volumes = Object.values(state.register.volumes).map((volume) =>
		volume === record ? { ...record, remainingStock: [] } : volume
	);
	return {
		register: createVolumePassportRegister(volumes, state.register.topology),
		ledger: exchange.ledger
	};
}

const oneFruit = /* Exact arithmetic: one fruit per intervention. */ 1;
const newState = /* Exact arithmetic: a new volume has no age, damage or vacancy time. */ 0;

function readFruitPhase(address: string, sources: readonly VolumeStock[], state: DigestState) {
	const held = Object.values(state.register.volumes).flatMap(readVolumeStock);
	const phases = held
		.filter(({ source }) => source === address)
		.map(({ buildPhase }) => buildPhase);
	for (const { source, origin } of state.ledger.lots)
		if (source === address) phases.push(origin?.buildPhase ?? newState);
	return Math.max(...sources.map(({ buildPhase }) => buildPhase), ...phases) + 1;
}

function readFruit(task: Extract<DigestTask, { kind: 'fruit' }>, state: DigestState): DigestState {
	validateVolumeIntent(task.target);
	if (typeof task.material !== 'string' || !task.material.trim())
		throw new RangeError('Expected fruit material');
	if (
		typeof task.nutrientKg !== 'number' ||
		!Number.isFinite(task.nutrientKg) ||
		task.nutrientKg < 0
	)
		throw new RangeError('Invalid fruit nutrient mass');
	if (readVolumePassport(state.register, task.target.address)) return state;
	const request = {
		material: task.material,
		materialM3: task.target.volumeM3,
		nutrientKg: task.nutrientKg
	};
	if (readPulseReserve(state.ledger, request, oneFruit) === 0) return state;
	const withdrawn = readBankExchange(state.ledger, { ...request, kind: 'withdraw' });
	if (!withdrawn) return state;
	const sources = withdrawn.contributions.flatMap(({ source, origin }) => {
		if (origin) return [origin];
		const record = readVolumePassport(state.register, source);
		return record ? [...readVolumeStock({ ...record, remainingStock: undefined })] : [];
	});
	const predecessor = sources[0];
	if (!predecessor) throw new RangeError('Fruit requires a retained source passport');
	const fruit = createVolumePassport({
		...task.target,
		vacancy: { vacant: task.target.use === 'vacant', ticks: newState },
		damage: newState,
		foundation: predecessor.foundation,
		age: {
			buildPhase: readFruitPhase(task.target.address, sources, state),
			ageTicks: newState
		},
		provenance: {
			material: request.material,
			reclaimedFrom: predecessor.source,
			history: [...withdrawn.contributions.flatMap(({ history }) => history), task.address]
		}
	});
	return {
		register: createVolumePassportRegister(
			[...Object.values(state.register.volumes), fruit],
			state.register.topology
		),
		ledger: withdrawn.ledger
	};
}

function validateFruitTask(task: Extract<DigestTask, { kind: 'fruit' }>) {
	validateVolumeIntent(task.target);
	if (typeof task.material !== 'string' || !task.material.trim())
		throw new RangeError('Expected fruit material');
	if (
		typeof task.nutrientKg !== 'number' ||
		!Number.isFinite(task.nutrientKg) ||
		task.nutrientKg < 0
	)
		throw new RangeError('Invalid fruit nutrient mass');
}

export function validateDigestTask(task: DigestTask) {
	if (!task || typeof task !== 'object') throw new RangeError('Invalid digest action');
	if (task.kind === 'reclaim') {
		if (typeof task.source !== 'string' || !task.source.trim())
			throw new RangeError('Expected reclaim source address');
		return;
	}
	if (task.kind !== 'fruit') throw new RangeError('Invalid digest action');
	validateFruitTask(task);
}

export function buildDigestAndFruit(task: DigestTask, state: DigestState) {
	validateDigestTask(task);
	if (task.kind === 'reclaim') return readDigestDeposit(task, state);
	if (task.kind === 'fruit') return readFruit(task, state);
	throw new RangeError('Invalid digest action');
}
