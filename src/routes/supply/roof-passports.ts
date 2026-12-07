import type { ModulePassport, ModulePassportRegister } from '../../lib/domain/module-body';
import { createRoofBasinStudyPassport } from '../../lib/world/house';
import { readBaseCity, type BaseCity } from '../_base-city/base-city';
import { readRoofModule, roofModuleId } from '../_base-city/roof-modules';
import { isPlanted } from './parts';

export function readRoofModules(
	building: ReturnType<BaseCity['readBuildings']>[number],
	index: number,
	passport: ModulePassport
) {
	if (!isPlanted(index)) return;
	const { portal, build } = building;
	const body = build.geometry.bodies.find(({ footprintM }) => footprintM.length >= 4);
	if (!body) return;
	const { id, footprintM, bounds, heightM, stories } = body;
	const topZ = bounds.max[2];
	const register: ModulePassportRegister = {
		version: 'module-passports/1',
		bodies: { [roofModuleId(portal.id, id)]: passport }
	};
	const roof = readRoofModule(portal.id, id, footprintM, topZ - heightM / stories, topZ, register);
	return roof ? [roof] : undefined;
}

/** Reads the base city with live th-23 roof-water passports attached to occupied planted roof cells. */
export function readSupplyCity(seed?: number): BaseCity {
	const base = readBaseCity(seed);
	const passport = createRoofBasinStudyPassport();
	const buildings = base.readBuildings();
	return {
		...base,
		houses: base.houses.map((house, i) => ({
			...house,
			modules: house.modules ?? readRoofModules(buildings[i], house.index, passport)
		}))
	};
}
