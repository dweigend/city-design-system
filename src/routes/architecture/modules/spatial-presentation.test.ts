import { readAddressedStudy } from '../../../lib/world/architecture-studies';
import { expect, test } from 'bun:test';
import { defaultPlanGrid } from '../../../config/module-study';
import { latticeVariants } from '../../../lib/domain/city-volume';
import { latticeChoices } from '../../../lib/world/architecture-site';
import { createExample } from './example';
import { projectStudy } from './projection';
import { createSite } from './study-site';

const spatial = latticeChoices.filter(
	(lattice) => !latticeVariants.some((frame) => frame === lattice)
);
const view = { system: 'frame', suggestions: true, guide: true };

test.each(spatial)(
	'%s keeps opaque bodies, stroke-only structural members and an exterior guide',
	(lattice) => {
		const site = createSite(defaultPlanGrid, lattice);
		const parts = projectStudy(site, readAddressedStudy(site, createExample(site), view), view);
		const frame = parts.filter(({ id }) => id.startsWith('structure/'));
		expect(frame.length).toBeGreaterThan(0);
		expect(
			frame.every(({ fillVisible, stroke }) => fillVisible === false && stroke?.hidden === 0)
		).toBe(true);
		const body = parts.find(({ id }) => id.startsWith('module/'));
		expect(body).toMatchObject({ color: '--model-white', finish: 'matte' });

		expect(parts.find(({ id }) => id === 'module-study-growth')?.fillVisible).toBe(false);
		const guide = parts.find(({ id }) => id === 'module-study-guide');
		expect(guide?.strokeSegments?.length).toBeGreaterThan(0);
		expect(guide?.strokeSegments?.length).toBeLessThan(site.lattice.edges.length * 6);
		expect(guide?.stroke?.hidden).toBe(0);
	}
);

test('the box study keeps the original frame and full guide', () => {
	const site = createSite(defaultPlanGrid, 'box');
	const parts = projectStudy(site, readAddressedStudy(site, createExample(site), view), view);
	expect(
		parts.some(
			({ id, shape }) =>
				id.startsWith('structure/') && shape.kind === 'mesh' && shape.indices.length > 0
		)
	).toBe(true);
	const guide = parts.find(({ id }) => id === 'module-study-guide');
	expect(guide?.strokeSegments?.length).toBe(site.lattice.edges.length * 6);
});
