import { defaults } from '../../config/supply-loop';
import { defineCurve, readCurve } from '../../lib/core/time-curve';
import {
	readPortKey,
	readPortRef,
	type ModuleInfrastructurePort,
	type WaterStorage
} from '../../lib/domain/module-body';
import { dayCurves } from './day-curves';
import type { SupplySystem } from './network';

const hours = defaults.supplyDayHours / defaults.supplyLaneSamples;
const samples = Array.from({ length: defaults.supplyLaneSamples }, (_, i) => {
	const at = i / defaults.supplyLaneSamples;
	const middle = at + hours / defaults.supplyDayHours / 2;
	return {
		at,
		runoff: readCurve(dayCurves.runoff, middle),
		demand: readCurve(dayCurves.demand, middle)
	};
});

function portKey({ aperture }: ModuleInfrastructurePort) {
	return readPortKey(readPortRef(aperture));
}

function portBudget({ service: { capacity } }: ModuleInfrastructurePort) {
	return capacity?.unit === 'm³/h' ? Math.max(0, capacity.value) * hours : Infinity;
}

function createPortBudgets(ports: readonly ModuleInfrastructurePort[]) {
	const budgets = new Map<string, number>();
	for (const port of ports) {
		const key = portKey(port);
		if (!budgets.has(key)) budgets.set(key, portBudget(port));
	}
	return budgets;
}

function consumePorts(
	ports: readonly ModuleInfrastructurePort[],
	budgets: Map<string, number>,
	requestedM3: number
) {
	let taken = 0;
	for (const port of ports) {
		if (taken >= requestedM3) break;
		const key = portKey(port);
		const left = budgets.get(key) ?? 0;
		const share = Math.min(requestedM3 - taken, left);
		if (share <= 0) continue;
		budgets.set(key, left - share);
		taken += share;
	}
	return taken;
}

function runPass(stores: readonly WaterStorage[], reserves: number[], sharePeakM3h: number) {
	const allInlets = stores.flatMap(({ inlets }) => inlets);
	const allOutlets = stores.flatMap(({ outlets }) => outlets);
	return samples.map(({ at, runoff, demand }) => {
		const inletLeft = createPortBudgets(allInlets);
		const outletLeft = createPortBudgets(allOutlets);
		let reserveM3 = 0;
		let suppliedM3 = 0;
		for (let i = 0; i < stores.length; i++) {
			const store = stores[i];
			const startM3 = reserves[i];
			reserveM3 += startM3;
			const spaceM3 = Math.max(0, store.capacityM3 - startM3);
			const incomingM3 = consumePorts(
				store.inlets,
				inletLeft,
				Math.min(spaceM3, runoff * defaults.supplyRoofRunoffM3h * hours)
			);
			const fullM3 = Math.min(store.capacityM3, startM3 + incomingM3);
			const deliveredM3 = consumePorts(
				store.outlets,
				outletLeft,
				Math.min(fullM3, demand * sharePeakM3h * hours)
			);
			reserves[i] = fullM3 - deliveredM3;
			suppliedM3 += deliveredM3;
		}
		return { at, demand, reserveM3, storageFlowM3h: suppliedM3 / hours };
	});
}

/** Water delivered by connected stores and by the central main over one repeating day. */
export function readWaterDay(water: SupplySystem | undefined) {
	const stores = water?.waterStorage?.filter(
		({ inlets, outlets }) => inlets.length && outlets.length
	);
	if (!stores?.length || !water) return;
	const peakM3h = water.served.length * defaults.supplyWaterDemandM3h;
	const sharePeakM3h = peakM3h / stores.length;
	const runoffH = samples.reduce((sum, { runoff }) => sum + runoff * hours, 0);
	const demandH = samples.reduce((sum, { demand }) => sum + demand * hours, 0);
	const reserves = stores.map(({ capacityM3, inlets, outlets }) => {
		const inCap = Math.min(
			defaults.supplyRoofRunoffM3h,
			inlets.reduce((sum, port) => sum + portBudget(port) / hours, 0)
		);
		const outCap = Math.min(
			sharePeakM3h,
			outlets.reduce((sum, port) => sum + portBudget(port) / hours, 0)
		);
		return runoffH * inCap > demandH * outCap ? capacityM3 : 0;
	});
	runPass(stores, reserves, sharePeakM3h);
	const settled = runPass(stores, reserves, sharePeakM3h);
	const capacityM3 = stores.reduce((sum, store) => sum + store.capacityM3, 0);
	const readings = settled.map(({ at, demand, reserveM3, storageFlowM3h }) => {
		const demandM3h = demand * peakM3h;
		return {
			at,
			demandM3h,
			reserveM3,
			storageFlowM3h,
			mainDemandM3h: Math.max(0, demandM3h - storageFlowM3h)
		};
	});
	const demandCurve = defineCurve(
		readings.map(({ at, mainDemandM3h }) => ({
			at,
			value: mainDemandM3h / peakM3h,
			ease: 'linear'
		}))
	);
	return { capacityM3, readings, demandCurve };
}
