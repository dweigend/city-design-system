import { required } from '../../lib/core/invariant';
import { readStoreyElevation } from '../../lib/domain/cell-space';
import type { ModulePassport, ModulePassportRegister } from '../../lib/domain/module-body';
import { buildTestHouse } from '../../lib/world/architecture-studies';
import { readBaseCity, type BaseCity } from '../_base-city/base-city';
import { readRoofModule, roofModuleId } from '../_base-city/roof-modules';
import { isPlanted } from './parts';

function readTestHouseRoofPassport(seed: number): ModulePassport {
	const house = buildTestHouse(seed, { id: 'th-23' });
	return required(
		house.bodies.find((body) => body.passport)?.passport,
		'th-23 roof basin passport'
	);
}

export function readRoofModules(
	building: ReturnType<BaseCity['readBuildings']>[number],
	index: number,
	passport: ModulePassport
) {
	if (!isPlanted(index)) return;
	const { portal, space, house } = building;
	const cellIndex = house.cells.findIndex(
		({ fromStorey, toStorey }, i) => toStorey > fromStorey && space.cells[i].quad.length === 4
	);
	if (cellIndex < 0) return;
	const { fromStorey, toStorey } = house.cells[cellIndex];
	if (toStorey <= fromStorey) return;
	const { id, quad } = space.cells[cellIndex];
	const register: ModulePassportRegister = {
		version: 'module-passports/1',
		bodies: { [roofModuleId(portal.id, id)]: passport }
	};
	const roof = readRoofModule(
		portal.id,
		id,
		quad,
		readStoreyElevation(space, toStorey - 1),
		readStoreyElevation(space, toStorey),
		register
	);
	return roof ? [roof] : undefined;
}

/** Reads the base city with live th-23 roof-water passports attached to occupied planted roof cells. */
export function readSupplyCity(seed?: number): BaseCity {
	const base = readBaseCity(seed);
	const passport = readTestHouseRoofPassport(base.seed);
	const buildings = base.readBuildings();
	return {
		...base,
		houses: base.houses.map((house, i) => ({
			...house,
			modules: house.modules ?? readRoofModules(buildings[i], house.index, passport)
		}))
	};
}
