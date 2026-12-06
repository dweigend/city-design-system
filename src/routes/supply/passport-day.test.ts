import { expect, test } from 'bun:test';
import { required } from '../../lib/core/invariant';
import { encodeKey } from '../../lib/core/ref';
import { buildFreeBody, readWaterStorage, type ModulePassport } from '../../lib/domain/module-body';
import { readScore } from '../../lib/domain/motion-score';
import { buildTestHouse } from '../../lib/world/architecture-studies';
import { readBaseCity } from '../_base-city/base-city';
import { roofModuleId } from '../_base-city/roof-modules';
import { buildSupplyLoop } from './day-loop';
import { readRoofModules, readSupplyCity } from './roof-passports';
import { readSystems } from './systems';

type Infrastructure = NonNullable<ModulePassport['infrastructure']>;
const seed = 7;
const [building] = readBaseCity(seed).readBuildings();
const cell = building.house.cells.findIndex(({ fromStorey, toStorey }) => fromStorey < toStorey);
const roofId = roofModuleId(building.portal.id, building.space.cells[cell].id);

function makeCity(capacity: number, socket = 'top') {
	const infrastructure: Infrastructure = {
		ports: [
			{ id: 'runoff', socket: '["side","0"]', service: 'water', direction: 'in' },
			{ id: 'drain', socket, service: 'water', direction: 'out' }
		],
		storage: [{ id: 'roof-store', kind: 'tank', capacity, unit: 'm³', ports: ['runoff', 'drain'] }]
	};
	return readBaseCity(seed, {
		version: 'module-passports/1',
		bodies: { [roofId]: { infrastructure } }
	});
}

test('the regular supply loop resolves surviving roof ports and buffers peak demand by passport capacity', () => {
	const small = buildSupplyLoop(makeCity(1));
	const largeCity = makeCity(8);
	const large = buildSupplyLoop(largeCity);
	const closed = buildSupplyLoop(makeCity(8, 'removed-socket'));
	const water = (loop: ReturnType<typeof buildSupplyLoop>) =>
		required(
			loop.systems.find(({ kind }) => kind === 'water'),
			'water main'
		);
	expect(water(large)).toEqual(
		required(
			readSystems(largeCity).systems.find(({ kind }) => kind === 'water'),
			'resolved water main'
		)
	);
	expect(water(large).waterPorts?.map(({ service }) => service.id)).toEqual(['runoff', 'drain']);
	expect(water(closed).waterPorts?.map(({ service }) => service.id)).toEqual(['runoff']);
	expect(water(large).branches).toHaveLength(water(closed).branches.length + 1);
	expect(water(large).waterStorage?.map(({ capacityM3 }) => capacityM3)).toEqual([8]);
	expect(water(closed).waterStorage?.[0].outlets).toEqual([]);
	expect(closed.waterDay).toBeUndefined();

	const more = required(large.waterDay, 'large roof water day');
	const less = required(small.waterDay, 'small roof water day');
	expect(less.capacityM3).toBe(1);
	expect(more.capacityM3).toBe(8);
	expect(Math.max(...more.readings.map(({ reserveM3 }) => reserveM3))).toBeCloseTo(8);
	const peak = more.readings.findIndex(
		({ demandM3h, storageFlowM3h }, i) =>
			demandM3h > 0 && storageFlowM3h > 0 && less.readings[i].storageFlowM3h === 0
	);
	expect(peak).toBeGreaterThanOrEqual(0);
	const { at, demandM3h, mainDemandM3h, storageFlowM3h } = more.readings[peak];
	expect(mainDemandM3h + storageFlowM3h).toBeCloseTo(demandM3h);
	expect(mainDemandM3h).toBeLessThan(less.readings[peak].mainDemandM3h);
	expect(readScore(large.score, at * large.score.durationS).values.demand).toBeLessThan(
		readScore(small.score, at * small.score.durationS).values.demand
	);
}, 30_000);

test('the regular supply page inherits th-23 capacity and port ratings on occupied roof cells', () => {
	const [expected] = readWaterStorage(buildTestHouse(seed, { id: 'th-23' }).bodies[0]);
	const city = readSupplyCity(seed);
	const loop = buildSupplyLoop(city);
	const water = required(
		loop.systems.find(({ kind }) => kind === 'water'),
		'regular supply water system'
	);
	const stores = required(water.waterStorage, 'regular supply water stores');
	expect(stores.length).toBeGreaterThan(0);
	for (const store of stores) {
		expect(store.capacityM3).toBe(expected.capacityM3);
		expect(store.inlets.map(({ service }) => service.capacity)).toEqual(
			expected.inlets.map(({ service }) => service.capacity)
		);
		expect(store.outlets.map(({ service }) => service.capacity)).toEqual(
			expected.outlets.map(({ service }) => service.capacity)
		);
	}
	expect(loop.waterDay?.capacityM3).toBeCloseTo(stores.length * expected.capacityM3);
}, 30_000);

test('a full first store does not exhaust a shared inlet needed by an empty second store', () => {
	const base = readBaseCity(seed);
	const west = encodeKey(['side', '3']);
	const east = encodeKey(['side', '1']);
	const sharedBody = buildFreeBody({
		body: 'shared-inlet-roof',
		frame: 'world',
		originM: [base.houses[0].door[0], base.houses[0].door[1], base.houses[0].front.topZ],
		sizeM: [4, 4, 2],
		bearing: 'ground',
		passport: {
			infrastructure: {
				ports: [
					{
						id: 'shared-in',
						socket: west,
						service: 'water',
						direction: 'in',
						capacity: { value: 1, unit: 'm³/h' }
					},
					{
						id: 'trickle-out',
						socket: east,
						service: 'water',
						direction: 'out',
						capacity: { value: 0.001, unit: 'm³/h' }
					},
					{
						id: 'main-out',
						socket: 'top',
						service: 'water',
						direction: 'out',
						capacity: { value: 4, unit: 'm³/h' }
					}
				],
				storage: [
					{
						id: 'always-full',
						kind: 'basin',
						capacity: 0.05,
						unit: 'm³',
						ports: ['shared-in', 'trickle-out'],
						depthM: 0.25
					},
					{
						id: 'active-second',
						kind: 'basin',
						capacity: 12,
						unit: 'm³',
						ports: ['shared-in', 'main-out'],
						depthM: 0.5
					}
				]
			}
		}
	});
	const loop = buildSupplyLoop({
		...base,
		houses: base.houses.map((house, i) => (i === 0 ? { ...house, modules: [sharedBody] } : house))
	});
	const readings = required(loop.waterDay, 'shared inlet water day').readings;
	const peakReserve = Math.max(...readings.map(({ reserveM3 }) => reserveM3));
	const peakDelivery = Math.max(...readings.map(({ storageFlowM3h }) => storageFlowM3h));
	expect(peakReserve).toBeGreaterThan(0.5);
	expect(peakDelivery).toBeGreaterThan(0.1);
}, 30_000);

test('roof passport attachment skips an occupied five-corner cell for the next quad cell', () => {
	const passport = required(
		buildTestHouse(seed, { id: 'th-23' }).bodies[0].passport,
		'th-23 passport'
	);
	const pentagon = [
		[0, 0],
		[4, 0],
		[5, 2],
		[4, 4],
		[0, 4]
	] as const;
	const quad = [
		[6, 0],
		[10, 0],
		[10, 4],
		[6, 4]
	] as const;
	const synthetic = {
		...building,
		space: {
			...building.space,
			cells: [
				{ ...building.space.cells[0], id: 'pent-cell', quad },
				{ ...building.space.cells[0], id: 'quad-cell', quad }
			].map((entry, i) => (i === 0 ? { ...entry, quad: pentagon } : entry))
		},
		house: {
			...building.house,
			cells: [
				{ ...building.house.cells[0], id: 'pent-cell', fromStorey: 0, toStorey: 1 },
				{ ...building.house.cells[0], id: 'quad-cell', fromStorey: 0, toStorey: 1 }
			]
		}
	};
	const modules = readRoofModules(synthetic, 0, passport);
	expect(modules?.map(({ id }) => id)).toEqual([roofModuleId(building.portal.id, 'quad-cell')]);
});
