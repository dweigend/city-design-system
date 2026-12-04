import { expect, test } from 'bun:test';
import { example } from './example';
import { addressSpaceOp, architectureGraph } from './index';

test('the first registered operation exposes the shared plan-to-site pipeline', () => {
	expect(architectureGraph.ids[0]).toBe('address-space');
	expect(architectureGraph.get('address-space')).toBe(addressSpaceOp);
	expect(addressSpaceOp.ports).toEqual({ inputs: ['plan'], outputs: ['site'] });
	const result = example();
	if (!result?.ok) throw new Error('Expected the fixed site');
	expect(result.value.space.cells.map(({ id }) => id)).toEqual(
		result.value.lattice.solids.map(({ id }) => id)
	);
});

test('the operation forwards a declared plan error', () => {
	expect(
		addressSpaceOp.run(
			{ kind: 'subgrid', variant: 'frontage-strip', parcels: [] },
			{ lattice: 'box', sizing: { datumZ: 0, levelHeightM: 3 } }
		)
	).toMatchObject({ ok: false, code: 'empty-plan' });
});
