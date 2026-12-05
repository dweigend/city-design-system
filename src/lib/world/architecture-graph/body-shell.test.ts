import { expect, test } from 'bun:test';
import { readLoopCenter } from '../../domain/address-space';
import { bodyPlacementDefaults, fitModuleBody, worldBodyFrame } from '../../domain/module-body';
import { bodyShellOp } from './body-shell';
import { createOccupiedSite } from './index';
import { example } from './example';

function notch(offsetM: number) {
	const addressed = example();
	if (!addressed?.ok) throw new Error('Expected the fixed site');
	const { value: site } = addressed;
	const occupy = (x: number, y: number) => {
		if (x === -2.5 && y === -2.5) return 'core';
		if (x === -7.5 || y === -7.5) return 'ell';
	};
	const occupancy = new Map(
		site.space.cells.flatMap(({ id, level, faces }) => {
			const [x, y] = readLoopCenter(faces.flatMap(({ loop }) => loop));
			const owner = level === 0 && occupy(x, y);
			return owner ? [[id, owner] as const] : [];
		})
	);
	const { structureSite } = createOccupiedSite({ site, occupancy });
	const bodies = structureSite.bodies.map((body) =>
		body.id === 'core'
			? fitModuleBody(body, { ...bodyPlacementDefaults, body: body.id, fill: [0.5, 0.5, 1] })
			: body
	);
	const frame = { ...worldBodyFrame, frame: 'shell-frame' };
	const state = { bodies, placed: ['core'], frames: new Map([[frame.frame, frame]]) };
	return bodyShellOp.run(
		{ state, site: structureSite },
		{
			version: 'body-model/1',
			body: 'shell',
			core: ['core'],
			frame: frame.frame,
			offsetM,
			thicknessM: 0.12,
			facets: 4,
			rimM: 1.5
		}
	);
}

test('plates and legs fit inside the empty notch of an L-shaped cell union', () => {
	const result = notch(0.9);
	expect(result).toMatchObject({ ok: true });
	if (!result.ok) throw new Error(result.message);
	expect(result.value.shells?.[0].geometry.pieces).toHaveLength(8);
	expect(result.value.shells?.[0].legs.length).toBeGreaterThan(0);
});

test('a plate crossing the wall of the notch is rejected', () => {
	expect(notch(2)).toMatchObject({
		ok: false,
		code: 'invalid-shell',
		message: 'Shell plates cross body ell'
	});
});

test('a leg crossing the notch wall is rejected even when its plate clears', () => {
	expect(notch(1.6)).toMatchObject({
		ok: false,
		code: 'invalid-shell',
		message: 'Support clearance blocked by ell'
	});
});
