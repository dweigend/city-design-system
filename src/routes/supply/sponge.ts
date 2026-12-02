import { buildConduits, buildPowerStation } from './conduits';
import {
	buildDistrictHouses,
	districtFit,
	grove,
	houseDrawing,
	infrastructure,
	rectangle,
	slab
} from './district';
import {
	buildPlantedBank,
	buildWaterworks,
	retention,
	storage,
	type Condition,
	type Measures
} from './waterworks';

function buildDistrict() {
	const houses = buildDistrictHouses();
	const park = grove('district/grove', rectangle(29, 4, 43, 26), 0.05, 84);
	const ground = [
		...buildWaterworks(),
		...buildPowerStation(),
		slab('district/service-lane', rectangle(-43, -5, 41, 4), 0, 0.12, '--paper-3'),
		...park,
		...buildConduits(houses)
	].map(infrastructure);
	return {
		ground,
		district: {
			id: 'supply-district',
			buildingIds: houses.map(({ id }) => id),
			partIds: [...ground, ...houses.flatMap(({ drawables }) => drawables)].map(({ id }) => id)
		},
		solidHouses: houseDrawing(houses, false),
		transparentHouses: houseDrawing(houses, true),
		roofs: houses.flatMap(({ roofBeds }) => roofBeds)
	};
}

function buildFrame(
	{ ground, district, solidHouses, transparentHouses, roofs }: ReturnType<typeof buildDistrict>,
	condition: Condition,
	measures: Measures,
	plantedBank: ReturnType<typeof buildPlantedBank>
) {
	const cistern = storage(condition, measures);
	const drawables = [
		...ground,
		...retention(condition, measures, plantedBank).map(infrastructure),
		...cistern.drawables.map(infrastructure),
		...(measures === 'sponge' ? roofs : [])
	];
	return {
		district,
		storage: cistern.label,
		fit: districtFit,
		view: 'iso' as const,
		drawables: [...drawables, ...solidHouses],
		transparent: [...drawables, ...transparentHouses]
	};
}

/** R19 Picture 1. Builds one fixed district on demand and retains its four frames for one viewer. */
export function createSpongePicture() {
	let district: ReturnType<typeof buildDistrict> | undefined;
	let plantedBank: ReturnType<typeof buildPlantedBank> | undefined;
	const frames = new Map<string, ReturnType<typeof buildFrame>>();
	return (condition: Condition, measures: Measures) => {
		const key = `${condition}/${measures}`;
		const saved = frames.get(key);
		if (saved) return saved;
		district ??= buildDistrict();
		if (measures === 'sponge') plantedBank ??= buildPlantedBank();
		const frame = buildFrame(district, condition, measures, plantedBank ?? []);
		frames.set(key, frame);
		return frame;
	};
}
