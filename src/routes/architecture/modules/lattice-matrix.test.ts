import { expect, test } from 'bun:test';
import { readClusters } from '../../../lib/domain/address-space';
import { readModuleCells } from '../../../lib/domain/module-body';
import { latticeChoices, planGridChoices } from '../../../lib/world/architecture-site';
import { createExample } from './example';
import { createSite } from './study-site';

for (const { id: grid } of planGridChoices) {
	test.each(latticeChoices)(
		`${grid} / %s resets to face-connected module bodies`,
		(lattice) => {
			const site = createSite(grid, lattice);
			const { occupancy } = createExample(site);
			const modules = readModuleCells(site, occupancy);
			expect(modules.size).toBeGreaterThan(0);
			for (const cells of modules.values())
				expect(readClusters(site.space, () => true, cells)).toHaveLength(1);
		},
		15_000
	);
}
