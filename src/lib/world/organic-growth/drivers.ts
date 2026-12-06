import { distance, dotProduct, unitVector, type Vec3 } from '../../core/geometry';
import {
	readMaterialDeposit,
	readMaterialReserve,
	readMaterialWithdrawal,
	validateVacancy,
	type MaterialLedger,
	type VolumePassport
} from '../../domain/volume-passport';

export function readRelayVacancy<T extends Readonly<{ vacancy: VolumePassport['vacancy'] }>>(
	frontier: readonly T[]
) {
	return frontier
		.filter(({ vacancy }) => {
			validateVacancy(vacancy);
			return vacancy.vacant;
		})
		.toSorted((a, b) => b.vacancy.ticks - a.vacancy.ticks);
}

export function readClaimSunlight(normal: Vec3, sunDirection: Vec3, exposure: number) {
	if (typeof exposure !== 'number' || !Number.isFinite(exposure) || exposure < 0 || exposure > 1)
		throw new RangeError('Exposure weight must be in [0, 1]');
	return Math.max(0, dotProduct(unitVector(normal), unitVector(sunDirection))) * exposure;
}

type ReserveRequest = Readonly<{ material: string; materialM3: number; nutrientKg: number }>;

export function readBankExchange(
	ledger: MaterialLedger,
	exchange: Readonly<
		| { kind: 'deposit'; passport: VolumePassport; materialM3: number; nutrientKg: number }
		| ({ kind: 'withdraw' } & ReserveRequest)
	>
) {
	if (exchange.kind === 'deposit') {
		return {
			ledger: readMaterialDeposit(ledger, exchange.passport, {
				materialM3: exchange.materialM3,
				nutrientKg: exchange.nutrientKg
			}),
			contributions: []
		};
	}
	return readMaterialWithdrawal(ledger, exchange);
}

export function readDivideCatchment<T extends Readonly<{ address: string; position: Vec3 }>>(
	point: Vec3,
	sinks: readonly T[]
) {
	return sinks.toSorted(
		(a, b) =>
			distance(point, a.position) - distance(point, b.position) ||
			(a.address < b.address ? -1 : Number(a.address !== b.address))
	);
}

export function readPulseReserve(ledger: MaterialLedger, request: ReserveRequest, budget: number) {
	if (
		!Number.isSafeInteger(budget) ||
		budget < 0 ||
		![request.materialM3, request.nutrientKg].every(
			(amount) => Number.isFinite(amount) && amount >= 0
		)
	)
		throw new RangeError('Invalid reserve pulse limits');
	const available = readMaterialReserve(ledger, request.material);
	const count = (stock: number, use: number) => (use === 0 ? budget : Math.floor(stock / use));
	return Math.min(
		budget,
		count(available.materialM3, request.materialM3),
		count(available.nutrientKg, request.nutrientKg)
	);
}
