import { readVolumeStock, readVolumeStockKey } from './stock';
import type { VolumePassport, VolumeStock } from './volume-types';

const emptyAmount = /* Exact arithmetic: no balance before credit. */ 0;

export type MaterialLot = Readonly<{
	source: string;
	material: string;
	materialM3: number;
	nutrientKg: number;
	history: readonly string[];
	origin?: VolumeStock;
}>;

export type MaterialLedger = Readonly<{
	version: 'material-ledger/1';
	lots: readonly MaterialLot[];
}>;

export function createMaterialLedger(): MaterialLedger {
	return { version: 'material-ledger/1', lots: [] };
}

export function readMaterialLotKey({ source, origin }: MaterialLot) {
	// Legacy lots without an origin record are treated as founding stock.
	return readVolumeStockKey({ source, buildPhase: origin?.buildPhase ?? emptyAmount });
}

function validateQuantity(value: number) {
	if (!Number.isFinite(value) || value < 0)
		throw new RangeError('Reserve quantities must be finite and nonnegative');
}

export function readMaterialDeposit(
	ledger: MaterialLedger,
	passport: VolumePassport,
	amount: Readonly<{ materialM3: number; nutrientKg: number }>
): MaterialLedger {
	validateQuantity(amount.materialM3);
	validateQuantity(amount.nutrientKg);
	const stock = readVolumeStock(passport);
	const available = stock.reduce((total, lot) => total + lot.volumeM3, 0);
	if (amount.materialM3 > available) throw new RangeError('Deposit exceeds remaining stock');
	const credited = new Set(ledger.lots.map(readMaterialLotKey));
	let remaining = amount.materialM3;
	const deposits = stock.flatMap((origin): MaterialLot[] => {
		const materialM3 = Math.min(remaining, origin.volumeM3);
		if (materialM3 === 0) return [];
		remaining -= materialM3;
		if (credited.has(readVolumeStockKey(origin)))
			throw new RangeError('Volume has already contributed to the reserve');
		return [
			{
				source: origin.source,
				material: origin.material,
				materialM3,
				nutrientKg: amount.nutrientKg * (materialM3 / amount.materialM3),
				history: [...origin.history, origin.source, 'deposit'],
				origin
			}
		];
	});
	return { ...ledger, lots: [...ledger.lots, ...deposits] };
}

export function readMaterialReserve(ledger: MaterialLedger, material?: string) {
	return ledger.lots.reduce(
		(sum, lot) => {
			if (material !== undefined && lot.material !== material) return sum;
			return {
				materialM3: sum.materialM3 + lot.materialM3,
				nutrientKg: sum.nutrientKg + lot.nutrientKg
			};
		},
		{ materialM3: emptyAmount, nutrientKg: emptyAmount }
	);
}

export function readMaterialWithdrawal(
	ledger: MaterialLedger,
	request: Readonly<{ material: string; materialM3: number; nutrientKg: number }>
) {
	validateQuantity(request.materialM3);
	validateQuantity(request.nutrientKg);
	const reserve = readMaterialReserve(ledger, request.material);
	if (reserve.materialM3 < request.materialM3 || reserve.nutrientKg < request.nutrientKg)
		return undefined;
	let materialM3 = request.materialM3;
	let nutrientKg = request.nutrientKg;
	const contributions: MaterialLot[] = [];
	const lots = ledger.lots.map((lot) => {
		if (lot.material !== request.material) return lot;
		const taken = {
			...lot,
			materialM3: Math.min(materialM3, lot.materialM3),
			nutrientKg: Math.min(nutrientKg, lot.nutrientKg)
		};
		if (taken.materialM3 > 0 || taken.nutrientKg > 0) contributions.push(taken);
		materialM3 -= taken.materialM3;
		nutrientKg -= taken.nutrientKg;
		return {
			...lot,
			materialM3: lot.materialM3 - taken.materialM3,
			nutrientKg: lot.nutrientKg - taken.nutrientKg
		};
	});
	return { ledger: { ...ledger, lots }, contributions };
}
