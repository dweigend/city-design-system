import { expect, test } from 'bun:test';
import { measurePolygon } from '../../core/geometry';
import { readPortRef } from '../../domain/module-body';
import { readClearSegment } from '../../domain/subsurface';
import { encodeKey } from '../../core/ref';
import {
	addressSpaceOp,
	bearOp,
	bodyStateOp,
	bodySpanOp,
	placedSiteOp,
	createOccupiedSite,
	readFoundedSubsurfaceSpec,
	subsurfaceSiteOp
} from './index';
import { addressSpace, plan } from './example';

test('subsurface works follow the founded occupancy and bearing pad addresses published by the body pipeline', () => {
	const addressed = addressSpaceOp.run(plan, { ...addressSpace, basement: true });
	if (!addressed.ok) throw new Error(addressed.message);
	const site = addressed.value;
	const ground = site.space.cells.find(({ level }) => level === 0);
	if (!ground) throw new Error('Expected addressed grade');
	const occupancy = new Map([[ground.id, 'house']]);
	const occupied = createOccupiedSite({ site, occupancy });
	const basementLevel = site.lattice.basementLevel;
	const basement = [...occupied.occupancy.keys()].find(
		(id) => basementLevel !== undefined && site.space.cell(id)?.level === basementLevel
	);
	if (!basement) throw new Error('Expected occupied basement');
	const bearing = bearOp.run(
		{ site: occupied.structureSite, connections: [] },
		{ system: 'stack' }
	);
	if (!bearing.ok) throw new Error(bearing.message);
	const nominal = bearing.value.foundations;
	const spec = {
		version: 'subsurface/1',
		address: 'survey',
		terrain: { mode: 'flat', origin: [0, 0], datumZ: 0 }
	} as const;
	const draft = readFoundedSubsurfaceSpec(spec, occupied.structureSite, nominal, 160);
	expect(draft.basements?.map(({ address }) => address)).toEqual([
		encodeKey(['basement', basement])
	]);
	expect(draft.footings?.map(({ address }) => address)).toEqual(nominal.map(({ id }) => id));
	const output = subsurfaceSiteOp.run(
		{ structure: occupied.structureSite, foundations: nominal },
		spec
	);
	expect(
		output.value.site.basements[0].excavation.reduce((volume, layer) => volume + layer.volumeM3, 0)
	).toBeCloseTo(75);
	expect(output.value.parts.some(({ slot }) => slot === 'foundation')).toBe(true);
	expect(occupancy.size).toBe(1);
});

function readRaisedSpanPorts() {
	const built = addressSpaceOp.run(plan, {
		...addressSpace,
		sizing: { datumZ: 0, levelHeightM: 5 }
	});
	if (!built.ok) throw new RangeError(built.message);
	const site = built.value;
	const east = (id: string) => {
		const next = site.space.cell(id)?.faces.find(({ normal }) => normal[0] > 0.9)?.across;
		return next ?? '';
	};
	const west = site.space.cells.find(({ level, id }) => level === 1 && east(east(id)));
	if (!west) throw new Error('Expected three adjacent bays on level one');
	const occupancy = new Map([
		[west.id, 'west'],
		[east(east(west.id)), 'east']
	]);
	const { structureSite } = createOccupiedSite({ site, occupancy });
	const a = structureSite.bodies.find(({ id }) => id === 'west');
	const b = structureSite.bodies.find(({ id }) => id === 'east');
	const from = a?.ports.find(({ frame }) => frame.normal[0] > 0.9);
	const to = b?.ports.find(({ frame }) => frame.normal[0] < -0.9);
	if (!from || !to) throw new Error('Expected opposing ports between raised bays');
	return { structureSite, from, to };
}

function readPlacedFrame() {
	const { structureSite, from, to } = readRaisedSpanPorts();
	const fit = bodySpanOp.run(
		{ site: structureSite, state: bodyStateOp.run(structureSite).value },
		{
			version: 'body-model/1',
			mode: 'tube',
			ends: [readPortRef(from), readPortRef(to)]
		}
	);
	if (!fit.ok) throw new Error(fit.message);
	if (!fit.value.spans?.length)
		throw new Error(fit.value.spanRejections?.[0].reason ?? 'Span was not built');
	const placed = placedSiteOp.run({ site: structureSite, state: fit.value });
	if (!placed.ok) throw new Error(placed.message);
	const { spanBearings, spanFootings, placementSolids } = placed.value.structureSite;
	// The separate connection bears on its own supports. The frame keeps its nominal lattice bodies.
	return { ...structureSite, spanBearings, spanFootings, placementSolids };
}

function frameWithFoundations() {
	const structure = readPlacedFrame();
	const bearing = bearOp.run({ site: structure, connections: [] }, { system: 'frame' });
	if (!bearing.ok) throw new Error(bearing.message);
	return { structure, bearing: bearing.value };
}

test('elevated frame column pads and a separately founded strut both occupy the survey', () => {
	const { structure, bearing } = frameWithFoundations();
	const { foundations } = bearing;
	const columns = foundations.filter(({ id }) => id.includes('column'));
	const span = structure.spanFootings?.[0];
	if (!columns.length || !span) throw new Error('Expected frame columns and a span footing');
	expect(foundations).toContainEqual(span);
	for (const part of [columns[0], span]) {
		if (part.shape.kind !== 'prism') throw new Error('Expected footing prism');
		const { base, top, polygon } = part.shape;
		const [x, y] = measurePolygon(polygon).centroid ?? polygon[0];
		const z = (base + top) / 2;
		const start = [x, y - 1.8, z] as const;
		const end = [x, y + 1.8, z] as const;
		const { value } = subsurfaceSiteOp.run(
			{ structure, foundations },
			{
				version: 'subsurface/1',
				address: 'frame survey',
				terrain: { mode: 'flat', origin: [0, 0], datumZ: 0 },
				footingPressureKpa: 15,
				utilities: [
					{
						kind: 'tunnel',
						address: 'conduit',
						service: 'water',
						start,
						end,
						clearanceM: 0.02,
						radiusM: 0.03
					}
				]
			}
		);
		const obstacle = value.site.obstacles.find(({ id }) => id === part.id);
		if (!obstacle) throw new Error('Survey dropped an authoritative bearing pad');
		expect(readClearSegment(start, end, [obstacle], 0)).toBe(false);
		const route = value.site.utilities[0].route;
		expect(route.length).toBeGreaterThan(2);
		expect(
			route
				.slice(1)
				.every((point, index) => readClearSegment(route[index], point, [obstacle], 0.05))
		).toBe(true);
	}
});
