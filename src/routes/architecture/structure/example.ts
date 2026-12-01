import { sum, type Vec3 } from '../../../lib/core/geometry';
import {
	createCityLattice,
	readLatticeBay,
	type StructuralColumn
} from '../../../lib/domain/city-volume';
import { runGravity } from '../../../lib/domain/structure';
import { buildAsset, type CityAssetHost } from '../../../lib/world/asset-registry';
import { riverCityRecipe } from '../../../lib/world/city-site';
import { createCityStructure } from '../../../lib/world/city-structure';
import { buildStructureStudy } from './study';

const datumZ = 0;
const model = 'box';
const column: StructuralColumn = {
	planCellId: 'bay',
	corners: [
		{ id: 'a', position: [0, 0, 0] },
		{ id: 'b', position: [10, 0, 0] },
		{ id: 'c', position: [10, 10, 0] },
		{ id: 'd', position: [0, 10, 0] }
	],
	neighbors: [null, null, null, null],
	levels: 1
};

function forces({ graph, loads }: ReturnType<typeof createCityStructure>) {
	return { loads, result: runGravity(graph, loads) };
}

/** Compares the Bible's study input and the lattice-bay frame asset's resolved host. */
export function structureConsumerExample(offset: Vec3 = [0, 0, 0]) {
	const columns = [
		{
			...column,
			corners: column.corners.map((corner) => ({
				...corner,
				position: sum(corner.position, offset)
			}))
		}
	];
	const elevation = datumZ + offset[2];
	const bible = buildStructureStudy(columns, elevation, model, riverCityRecipe);
	const sandboxLattice = createCityLattice(columns, elevation, model, riverCityRecipe);
	const host = {
		kind: 'lattice-bay',
		id: sandboxLattice.cells[0].id,
		datumZ: elevation,
		levelHeightM: riverCityRecipe.levelHeightM,
		model,
		readLattice: () => sandboxLattice
	} satisfies CityAssetHost;
	const asset = buildAsset('structure/frame-bay', host, {}, 0);
	const { members } = readLatticeBay(sandboxLattice, host.id);
	const sandbox = createCityStructure(host.readLattice(), host.datumZ, host.levelHeightM);
	return {
		graph: bible.graph,
		bible: forces(bible),
		sandbox: { ...forces(sandbox), asset, memberIds: members.map(({ id }) => id).sort() }
	};
}
