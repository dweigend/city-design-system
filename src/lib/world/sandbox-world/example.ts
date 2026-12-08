import { required } from '../../core/invariant';
import { createWorldReference, encodeKey } from '../../core/ref';
import { readCityColumns } from '../../domain/city-volume';
import { citySiteParams, createCitySite, readCityDistricts, readCityGrid } from '../city-site';
import { createSandboxWorld } from './index';

/** Opens a fixed valley and returns private parcels in the first perimeter block. */
export function example() {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	const columns = new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, layout.seed)).map((column) => [
			column.planCellId,
			column
		])
	);
	const world = createSandboxWorld(site, layout, columns);
	const block = required(
		world.holdings.blocks.find(({ plannedKind }) => plannedKind === 'block'),
		'perimeter block'
	);
	const parcels = world.holdings.parcels.filter(
		({ blockId, publicUse }) => blockId === block.id && !publicUse
	);
	return { world, town: { site, layout, columns }, parcels };
}

/** Exchanges one built house, its storey and its body address through sandbox/5. */
export function boundaryExample() {
	const {
		world,
		town: { site, layout, columns },
		parcels
	} = example();
	const trial = world.createDocument();
	for (const { id } of parcels) {
		const host = { kind: 'parcel', id } as const;
		trial.apply([world.place('house/courtyard-neutral', host)]);
		const placement = required(trial.readPlacement(host), 'trial house');
		const house = world.resolveHouse(placement);
		if (house?.status === 'placed') {
			const body = required(house.build.geometry.bodies[0], 'house body');
			const face = body.faces[0];
			const bodyId = face ? `bodies/${body.id}/${face.slot}` : `bodies/${body.id}`;
			const refs = [
				createWorldReference(world.world.id, 'storey', house.space.storeys[0].key),
				createWorldReference(world.world.id, 'house-part', encodeKey([house.id, bodyId]))
			];
			const json = trial.serialize();
			const consumer = createSandboxWorld(site, layout, columns);
			const document = consumer.restore(json);
			return { json, refs, readings: refs.map((ref) => consumer.resolveReference(ref, document)) };
		}
		trial.undo();
	}
	throw new Error('Expected a buildable parcel for the exchange');
}
