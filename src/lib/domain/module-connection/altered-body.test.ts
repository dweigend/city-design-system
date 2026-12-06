import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import type { ModuleBody } from '../module-body';
import { fixture } from './example';
import { fitConnection, moduleConnections } from './index';

function raiseGuest(body: ModuleBody, height: number): ModuleBody {
	return {
		...body,
		inserted: true,
		ports: body.ports.map((port) => {
			const [x, y, z] = port.frame.origin;
			return { ...port, frame: { ...port.frame, origin: [x, y, z + height] } };
		})
	};
}

test('a collar uses physical bearing distances for an inserted identity guest', () => {
	const stock = fixture();
	const spec = moduleConnections.matchPorts(stock).find(({ kind }) => kind === 'collar');
	if (!spec) throw new Error('Expected a stock collar');
	const bodies = stock.bodies.map((body) => (body.id === 'm3' ? raiseGuest(body, 1) : body));
	expect(fitConnection(spec, { ...stock, bodies })).toEqual({
		fits: false,
		reason: 'collar exceeds direct bearing gap'
	});
});

test('a gangway clears the moved gap owner and uses an inserted identity guest aperture', () => {
	const stock = fixture();
	const spec = moduleConnections.matchPorts(stock).find(({ kind }) => kind === 'gangway');
	if (!spec) throw new Error('Expected a stock gangway');
	const [floor] = stock.site.space.boundary('gap');
	const gapOwner: ModuleBody = {
		id: 'above-deck',
		cells: ['gap'],
		inserted: true,
		patches: [
			{
				...floor,
				cell: 'gap',
				inset: floor.loop.map(([x, y]): Vec3 => [x, y, 2])
			}
		],
		ports: []
	};
	const bodies = stock.bodies.map((body) => (body.id === 'm2' ? raiseGuest(body, 0.4) : body));
	const occupancy = new Map(stock.occupancy).set('gap', gapOwner.id);
	const fit = fitConnection(spec, { ...stock, occupancy, bodies: [...bodies, gapOwner] });
	if (!fit.fits) throw new Error(fit.reason);
	expect(Math.min(...fit.from.map((point) => point[2]))).toBeCloseTo(0.75);
});
