import { expect, test } from 'bun:test';
import { readIntegratedSubsurfaceStudy } from '../../world/architecture-studies';
import { projectSubsurfaceStudy } from './index';

test('the cutaway frames local ground works while the survey retains remote bearing pads', () => {
	const { model } = readIntegratedSubsurfaceStudy(35);
	if (!model?.site.section) throw new Error('Expected the exercised site section');
	const { site } = model;
	const right = model.site.section.plan.max[0];
	const ids = new Set(projectSubsurfaceStudy(model).map(({ id }) => id));
	const remote = site.footings.filter(({ bounds }) => bounds.min[0] > right);
	expect(remote.length).toBeGreaterThan(0);
	expect(remote.every(({ address }) => !ids.has(address))).toBe(true);
	expect(ids.has('court-pad')).toBe(true);
});
