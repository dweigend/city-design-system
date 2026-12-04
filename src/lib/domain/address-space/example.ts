import { createCityLattice, type StructuralColumn } from '../city-volume';
import { createAddressSpace, type SolidProvenance } from './index';

export function fixture(warp = 0) {
	const columns: readonly StructuralColumn[] = [
		{
			planCellId: 'west',
			corners: [
				{ id: 'a', position: [0, 0, 0] },
				{ id: 'b', position: [4, 0, 0] },
				{ id: 'e', position: [4, 4, warp] },
				{ id: 'f', position: [0, 4, 0] }
			],
			levels: 2,
			neighbors: [null, 'east', null, null]
		},
		{
			planCellId: 'east',
			corners: [
				{ id: 'b', position: [4, 0, 0] },
				{ id: 'c', position: [8, 0, 0] },
				{ id: 'd', position: [8, 4, 0] },
				{ id: 'e', position: [4, 4, warp] }
			],
			levels: 2,
			neighbors: [null, null, null, 'west']
		}
	];
	const lattice = createCityLattice(columns, 0, 'box', { levelHeightM: 3 });
	const owners = new Map(lattice.cells.map(({ id, planCellId }) => [id, planCellId]));
	const provenance: SolidProvenance = new Map(
		lattice.solids.map(({ id, bay }) => {
			const parcel = owners.get(bay) as string;
			return [id, { planCells: [parcel], parcels: [parcel] }];
		})
	);
	return { lattice, provenance };
}

export function example() {
	const { lattice, provenance } = fixture();
	return createAddressSpace(lattice, provenance);
}
