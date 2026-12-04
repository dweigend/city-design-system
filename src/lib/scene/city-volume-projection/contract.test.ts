import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import {
	columnRoof,
	createCityLattice,
	levelHeight,
	readCityColumns
} from '../../domain/city-volume';
import {
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityParcels
} from '../../world/city-site';
import {
	advanceCityGrowth,
	createCityGrowth,
	defaultCityGrowthRecipe,
	readCitySnapshot
} from '../../world/city-growth';
import { createParcelPlan } from '../../domain/parcels';
import { TerrainGrid } from '../../domain/terrain-grid';
import type { CityDrawable, FocusChoice } from './index';
import type { Drawable } from '../surface';
import { drawnInPencil } from './blocks';
import { example } from './example';
import {
	cityCameraHeightPreset,
	cityElevation,
	cityPresentation,
	cityProfile,
	createCityGrowthProjection,
	projectCityDistricts,
	projectCityLattice,
	projectCityTerrain,
	projectParcelPlanView,
	projectStoreyLattice
} from './index';
import { projectParcelPlan } from './parcel-plan';
import { cityElevationRangeM, planLineLiftM } from '../../../config/city-volume-projection';
import { memberRank } from './lattice';
import { clockwise } from './mesh';

const isDrawn = drawnInPencil(1201);

test('projects shaded district bodies with flat caps, exposed walls split at every level', () => {
	const { envelope, columns, datumZ } = example();
	const { drawables, focus } = envelope;
	const bodies = drawables.filter(({ role }) => role === 'body');
	expect(new Set(bodies.map(({ kind, color }) => `${kind} ${color}`))).toEqual(
		new Set(['detached --district-detached', 'block --district-block', 'center --district-center'])
	);
	expect(focus?.max[2]).toBe(Math.max(...columns.map((column) => columnRoof(column, datumZ))));
	const byId = new Map(columns.map((column) => [column.planCellId, column]));
	const storeysBelow = (column: (typeof columns)[number], floor: number) =>
		Math.ceil((columnRoof(column, datumZ) - floor) / levelHeight - 1e-9);
	for (const { kind, levels, drawn, shape, opacity, strokeSegments, warp } of bodies) {
		expect(opacity).toBeUndefined();
		const lines = drawables
			.filter(({ id }) => id.startsWith(`${kind}/${levels}${drawn ? '/drawn' : ''}`))
			.flatMap(({ strokeSegments: segments }) => segments ?? []);
		expect(lines.length).toBeGreaterThanOrEqual(strokeSegments?.length ?? 0);
		expect(lines.length).toBeGreaterThan(0);
		if (shape.kind !== 'mesh') throw new Error('Expected an indexed envelope mesh');
		expect(warp?.fill.length).toBe((2 * shape.positions.length) / 3);
		const expectedTriangles = columns
			.filter(
				(column) =>
					column.kind === kind && column.levels === levels && isDrawn(column.planCellId) === drawn
			)
			.reduce((count, column) => {
				let walls = 0;
				for (const [i, id] of column.neighbors.entries()) {
					const top = columnRoof(column, datumZ);
					const lower =
						id === null ? undefined : columnRoof(required(byId.get(id), 'neighbor'), datumZ);
					if (lower !== undefined && lower >= top) continue;
					const floor =
						lower ??
						Math.max(
							column.corners[i].position[2],
							column.corners[(i + 1) % column.corners.length].position[2]
						);
					walls += storeysBelow(column, floor);
				}
				return count + column.corners.length - 2 + 2 * walls;
			}, 0);
		expect(shape.indices).toHaveLength(3 * expectedTriangles);
	}
	// About one stock column in six is drawn in pencil, by a keyed draw.
	const drawnShare =
		columns.filter(({ planCellId }) => isDrawn(planCellId)).length / columns.length;
	expect(drawnShare).toBeGreaterThan(0.1);
	expect(drawnShare).toBeLessThan(0.25);
});

test('projects one glyph per joint and one segment per unique member on common planes', () => {
	const { datumZ, heightAt, lattice, members } = example();
	const [drawable] = members.drawables;
	const { shape } = drawable;
	if (shape.kind !== 'mesh') throw new Error('Expected a mesh of lattice joints');
	expect(shape.indices.length).toBe(24 * lattice.nodes.length);
	const strokes = members.drawables.flatMap(({ strokeSegments }) => strokeSegments ?? []);
	expect(strokes.length).toBe(6 * lattice.edges.length);
	for (let i = 0; i < strokes.length; i += 6) {
		for (const offset of [0, 3]) {
			const [x, y, z] = strokes.slice(i + offset, i + offset + 3);
			if (z < datumZ + levelHeight) expect(z).toBeCloseTo(heightAt(x, y), 8);
			else expect((z - datumZ) % levelHeight).toBeCloseTo(0);
		}
	}
});

test('omits the lattice drawable when there are no bays', () => {
	const { frame } = example();
	expect(
		projectCityLattice(
			{
				datumZ: 0,
				levelHeightM: 7,
				cells: [],
				faces: [],
				bayCorners: [],
				nodes: [],
				edges: [],
				solids: []
			},
			frame
		).drawables
	).toEqual([]);
});

test('keeps true scale at quarter distance and resolves to the stepped envelope at city distance', () => {
	const elevation = Math.PI / 8;
	const peak = 91;
	const near = cityProfile(500, 0.5, peak, elevation, false);
	const far = cityProfile(5000, 3.88, peak, elevation, false);
	const displayPeak = peak * far.factor;
	expect(near).toMatchObject({ factor: 1, detail: 1, uprights: 1, rims: 1, envelope: 0 });
	expect(far).toMatchObject({ detail: 0, uprights: 0, rims: 0, envelope: 1 });
	expect(displayPeak * Math.cos(elevation)).toBeCloseTo(500);
	expect(cityProfile(5000, 3.88, peak, elevation, false, 2.3).factor).toBe(2.3);
	expect(cityProfile(5000, 3.88, peak, elevation, true)).toEqual({ ...far, factor: 1 });
});

test('keeps the taper at zero for the quarter frame on narrow and wide canvases', () => {
	const elevation = Math.PI / 10;
	for (const pixels of [400, 1600]) {
		expect(cityProfile(500, 500 / pixels, 91, elevation, true).taper).toBe(0);
		expect(cityProfile(4200, 4200 / pixels, 91, elevation, true).taper).toBeGreaterThan(0.8);
	}
});

test('previews signed taper at city distance using the same projected geometry', () => {
	const { districts, envelope, members } = example();
	const viewport = { width: 4200, metersPerPixel: 4.2, center: [0, 0, 0] as const };
	const present = (taper: number) =>
		cityPresentation({
			terrain: [],
			envelope: envelope.drawables,
			members: members.drawables,
			focus: 'all',
			peak: districts.peakHeight,
			relief: 0,
			trueScale: true,
			maxProfileScale: 1,
			taper
		})(viewport);
	const upright = present(0);
	for (const taper of [-1, -0.5, 0.5, 1]) {
		const preview = present(taper);
		expect(preview).toHaveLength(upright.length);
		const changed = preview.filter(
			(part, index) => part.warp?.amount !== upright[index].warp?.amount
		);
		expect(changed.length).toBeGreaterThan(0);
		for (const part of changed) expect(Math.sign(part.warp?.amount ?? 0)).toBe(Math.sign(taper));
		for (const [index, part] of preview.entries()) {
			expect(part.id).toBe(upright[index].id);
			expect(part.shape).toBe(upright[index].shape);
			expect(part.strokeSegments).toBe(upright[index].strokeSegments);
		}
	}
});

test('winds roofs up and walls out, whatever the turn of the plan ring', () => {
	expect(
		clockwise([
			[0, 0],
			[0, 1],
			[1, 1],
			[1, 0]
		])
	).toBe(true);
	expect(
		clockwise([
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1]
		])
	).toBe(false);
	const city = createCitySite(undefined, { relief: 0.5 });
	const plan = readCityGrid(city, 1200);
	const terrain = projectCityTerrain(city, plan.grid, plan.plan);
	const columns = readCityColumns(plan.grid, readCityDistricts(city, plan));
	const { drawables } = projectCityDistricts(columns, plan.datumZ, terrain);
	for (const { role, shape } of drawables) {
		if ((role !== 'body' && role !== 'block') || shape.kind !== 'mesh') continue;
		const { positions: p, indices } = shape;
		for (let i = 0; i < indices.length; i += 3) {
			const [a, b, c] = indices.slice(i, i + 3).map((k) => p.slice(3 * k, 3 * k + 3));
			const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
			// A flat triangle is a roof and faces up; walls have no vertical normal component.
			if (a[2] === b[2] && b[2] === c[2]) expect(up).toBeGreaterThan(0);
		}
	}
}, 15_000);

test('ranks lattice members by direction, so the slants of a model stay its own', () => {
	expect(memberRank([0, 0, 0], [30, 0, 0.01], false)).toBe('rims');
	expect(memberRank([0, 0, 0], [30, 0, 3], true)).toBe('rims');
	expect(memberRank([0, 0, 0], [0.4, 0, 7], false)).toBe('uprights');
	expect(memberRank([0, 0, 0], [12, 9, 7], false)).toBe('detail');
	const { lattice, frame, taper } = example();
	const antiprism = createCityLattice(example().columns, example().datumZ, 'antiprism');
	const count = (value: typeof lattice) =>
		projectCityLattice(value, frame, taper).drawables.find(({ id }) => id === 'detail')
			?.strokeSegments?.length ?? 0;
	expect(count(lattice)).toBe(0);
	expect(count(antiprism)).toBeGreaterThan(0);
});

test('ten-storey lattice guides stay legible when individual floors fade', () => {
	const column = {
		planCellId: 'tower',
		levels: 120,
		neighbors: [null, null, null, null],
		corners: [
			{ id: 'a', position: [0, 0, 0] as const },
			{ id: 'b', position: [60, 0, 0] as const },
			{ id: 'c', position: [60, 60, 0] as const },
			{ id: 'd', position: [0, 60, 0] as const }
		]
	};
	const levelHeightM = 3.5;
	const datumZ = 0;
	const lattice = createCityLattice([column], datumZ, 'braced', { levelHeightM, maxLevels: 120 });
	const frame = {
		footprint: { width: 60, depth: 60 },
		toLocal: (x: number, y: number) => [x, y] as const
	};
	const { drawables: members } = projectCityLattice(lattice, frame, undefined, {
		datumZ,
		levelHeightM
	});
	const guides = required(
		members.find(({ id }) => id === 'lattice'),
		'lattice guides'
	);
	const floors = required(
		members.find(({ id }) => id === 'storeys'),
		'lattice floors'
	);
	const elevations = (line: Drawable) =>
		new Set(line.strokeSegments?.filter((_, index) => index % 3 === 2));
	expect(elevations(guides)).toContain(420);
	expect(elevations(guides)).toContain(35);
	expect(elevations(guides)).not.toContain(3.5);
	expect(elevations(floors)).toContain(3.5);
	expect(elevations(floors)).not.toContain(35);

	const present = cityPresentation({
		terrain: [],
		envelope: [],
		members,
		focus: 'lattice',
		peak: 420,
		relief: 0,
		trueScale: true,
		maxProfileScale: 1,
		levelHeightM,
		storeysPerLevel: 1,
		taper: 0
	});
	const frameAt = (metersPerPixel: number) =>
		present({ width: 600, metersPerPixel, center: [0, 0, 0] });
	const opacity = (list: readonly Drawable[], id: string) =>
		required(list.find((part) => part.id === id)?.stroke?.opacity, id);
	const close = frameAt(0.25);
	expect(opacity(close, 'storeys')).toBeGreaterThan(0);
	expect(close.find(({ id }) => id === 'storeys')?.stroke).toEqual(
		close.find(({ id }) => id === 'lattice')?.stroke
	);
	expect(opacity(frameAt(2), 'storeys')).toBe(0);
	expect(opacity(frameAt(2), 'lattice')).toBeGreaterThan(0);
});

test('styles plan overlays from their slots and reuses one list per viewport', () => {
	const city = createCitySite(undefined, { relief: 0.5 });
	const plan = readCityGrid(city, 2600);
	const terrain = projectCityTerrain(city, plan.grid, plan.plan);
	const overlays = terrain.projectWetPlan(plan.selectedCrossings);
	const crossing = required(
		overlays.find(({ id }) => id === 'selected-crossings'),
		'crossings'
	);
	expect(crossing.stroke?.color).toBe('--path');
	const present = (focus: FocusChoice) =>
		cityPresentation({
			terrain: [...terrain.drawables, ...overlays],
			envelope: [],
			members: [],
			focus,
			peak: 0,
			relief: 0.5,
			trueScale: true,
			maxProfileScale: 1,
			taper: 0
		});
	const viewport = { width: 2600, metersPerPixel: 2, center: [0, 0, 0] as const };
	const all = present('all');
	expect(all(viewport)).toBe(all({ ...viewport }));
	const byId = (list: readonly Drawable[], id: string) =>
		required(
			list.find((part) => part.id === id),
			id
		);
	const [inAll, inPlan] = [all(viewport), present('plan')(viewport)];
	expect(byId(inAll, 'water-plan').visible).toBe(false);
	expect(byId(inPlan, 'water-plan').visible).toBe(true);
	expect(byId(inAll, 'dry-plan').stroke?.opacity).toBeLessThan(
		byId(inPlan, 'dry-plan').stroke?.opacity ?? 0
	);
	expect(byId(inAll, 'selected-crossings').stroke).toEqual(crossing.stroke);
}, 15_000);

test('omits an empty district envelope and leaves the stage free to fit the terrain', () => {
	const { frame, datumZ } = example();
	const envelope = projectCityDistricts([], datumZ, frame);
	expect(envelope.drawables).toEqual([]);
	expect(envelope.focus).toBeUndefined();
	expect([...envelope.points()]).toEqual([]);
});

test('uses the same sampled mountain ground in the lattice and terrain triangles', () => {
	const city = createCitySite(undefined, { relief: 1 });
	const { grid } = readCityGrid(city, 1200, 'triangle');
	const { drawables, toLocal } = projectCityTerrain(city, grid);
	const shape = required(
		drawables.find(({ finish }) => finish === 'terrain'),
		'ground'
	).shape;
	if (shape.kind !== 'mesh') throw new Error('Expected triangle ground');
	const key = (position: readonly number[]) =>
		position.map((value) => Math.round(value * 1000)).join(',');
	const points = new Set(shape.indices.map((i) => key(shape.positions.slice(3 * i, 3 * i + 3))));
	for (const {
		position: [x, y, z]
	} of grid.vertices)
		expect(points.has(key([...toLocal(x, y), z]))).toBe(true);
}, 15_000);

test('the camera elevation never falls from quarter to whole city and does not jump', () => {
	for (const relief of [0, 0.5, 1]) {
		let previous = cityElevation(relief, 0);
		for (let width = 0; width <= cityElevationRangeM[1] + 500; width += 10) {
			const elevation = cityElevation(relief, width);
			expect(elevation).toBeGreaterThanOrEqual(previous - 1e-12);
			expect(elevation - previous).toBeLessThan((0.5 * Math.PI) / 180);
			previous = elevation;
		}
	}
});

test('projects both the ground and water elevations from the alternate city sampler', () => {
	const site = createCitySite((x) =>
		x < 0
			? { height: 240, waterKind: 'river', waterClearance: x, waterHeight: 245 }
			: { height: 240, waterKind: null, waterClearance: x }
	);
	const grid = TerrainGrid.create({
		seed: 42,
		variant: 'square',
		heightAt: () => 240,
		parameters: { cellSize: 50 },
		site: {
			origin: [0, 0],
			bearing: 0,
			outline: [
				[0, 0],
				[50, 0],
				[50, 50],
				[0, 50]
			]
		}
	});
	expect(site.valley).toBeNull();
	for (const heightScale of [1, 2.4]) {
		const { drawables } = projectCityTerrain(site, grid, grid, { heightScale });
		for (const [id, z] of [
			['ground', 240],
			['river', 245]
		] as const) {
			const shape = required(
				drawables.find((part) => part.id === id),
				id
			).shape;
			if (shape.kind !== 'mesh') throw new Error('Expected a sampled mesh');
			expect(shape.indices.length).toBeGreaterThan(0);
			expect(
				shape.positions.filter((_, i) => i % 3 === 2).every((height) => height === z * heightScale)
			).toBe(true);
		}
	}
	expect(() => projectCityTerrain(site, grid, grid, { heightScale: 0 })).toThrow(RangeError);
});

test('drapes occupied lane widths and holding outlines across pinned terrain faces', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, 1800);
	const terrain = projectCityTerrain(site, layout.grid, layout.plan);
	const holdingsPlan = readCityParcels(site, layout);
	const drawables = terrain.projectParcels(holdingsPlan);
	const planStroke = (mergedUnits: typeof holdingsPlan.mergedUnits) =>
		terrain
			.projectWetPlan(layout.selectedCrossings, mergedUnits)
			.find(({ id }) => id === 'dry-plan')?.strokeSegments?.length ?? 0;
	expect(planStroke(holdingsPlan.mergedUnits)).toBeLessThan(planStroke([]));
	const flat = projectParcelPlanView(holdingsPlan);
	expect(flat.map(({ id }) => id)).toEqual([
		'parcel-ground',
		'pedestrian-lanes',
		'holding-outlines',
		'larger-holdings'
	]);
	for (const { shape } of flat) {
		if (shape.kind !== 'mesh') throw new Error('Expected plan meshes');
		expect(new Set(shape.positions.filter((_, i) => i % 3 === 2)).size).toBeLessThanOrEqual(2);
	}
	const lanes = required(
		drawables.find(({ id }) => id === 'pedestrian-lanes'),
		'lane reserve'
	);
	const holdings = required(
		drawables.find(({ id }) => id === 'holding-outlines'),
		'holding outlines'
	);
	if (lanes.shape.kind !== 'mesh') throw new Error('Expected meshed lane widths');
	expect(lanes.shape.indices.length).toBeGreaterThan(0);
	expect(lanes.strokeSegments?.length ?? 0).toBeGreaterThan(0);
	expect(holdings.strokeSegments?.length ?? 0).toBeGreaterThan(0);
}, 30_000);

test('projects the interior of a public fill across a ten-meter terrain peak', () => {
	const outline = [
		[0, 0],
		[20, 0],
		[20, 20],
		[0, 20]
	] as const;
	const terrain = {
		kind: 'mesh',
		positions: [0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 10, 10, 10],
		indices: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]
	} as const;
	const grid: TerrainGrid = {
		vertices: outline.map(([x, y], i) => ({ id: String(i), position: [x, y, 0] })),
		cells: [{ id: 'a', vertexIds: ['0', '1', '2', '3'], neighbors: [null, null, null, null] }],
		identity: { variant: 'square' as const, scope: 'test-plan' },
		boundary: []
	};
	const plan = createParcelPlan({
		grid,
		lanes: [],
		plannedKinds: { a: 'open' },
		holdingRules: { open: { minimumFrontageM: 3 } },
		tolerance: {
			linearToleranceM: 0.000001,
			areaToleranceM2: 0.01,
			relativeAreaToleranceRatio: 1e-8
		}
	}).read();
	const fill = required(projectParcelPlan(terrain, (x, y) => [x, y], plan)[0], 'public ground');
	if (fill.shape.kind !== 'mesh') throw Error('Expected a public ground mesh');
	expect(fill.shape.indices).toHaveLength(12);
	for (let i = 0; i < fill.shape.positions.length; i += 3) {
		const [x, y, z] = fill.shape.positions.slice(i, i + 3);
		expect(z).toBeCloseTo(Math.min(x, y, 20 - x, 20 - y) + 2 * planLineLiftM, 8);
	}
	expect(Math.max(...fill.shape.positions.filter((_, i) => i % 3 === 2))).toBeCloseTo(10.64);
});

test('uses the supplied district kinds and camera height profile', () => {
	const { columns, datumZ, frame, taper } = example();
	const projected = projectCityDistricts(columns, datumZ, frame, taper, 0, ['block']);
	expect(projected.object.slots).toEqual(['block', 'shadow']);
	expect(new Set(projected.drawables.map(({ kind }) => kind))).toEqual(new Set(['block']));
	expect(() => projectCityDistricts(columns, datumZ, frame, taper, 0, ['block', 'block'])).toThrow(
		RangeError
	);
	const camera = { ...cityCameraHeightPreset, quarterElevationDeg: 45, peakFrameShare: 0.05 };
	const elevation = cityElevation(0, 2000, camera);
	expect(elevation).toBe(Math.PI / 4);
	expect(cityProfile(5000, 4, 91, elevation, false, Infinity, camera).factor).toBeLessThan(
		cityProfile(5000, 4, 91, elevation, false).factor
	);
	expect(() =>
		cityElevation(0, 2000, { ...cityCameraHeightPreset, cityElevationRangeM: [1000, 1000] })
	).toThrow(RangeError);
});

test('keeps exposed walls against excluded neighbors when filtering district kinds', () => {
	const { frame } = example();
	const zeroTaper = () => [0, 0] as const;
	const pair = [
		{
			planScope: 'test-plan',
			planCellId: 'a',
			districtId: 'd0',
			densityRegionId: 'r0',
			kind: 'block' as const,
			levels: 2,
			corners: [
				{ id: '0', position: [0, 0, 0] as const },
				{ id: '1', position: [20, 0, 0] as const },
				{ id: '2', position: [20, 20, 0] as const },
				{ id: '3', position: [0, 20, 0] as const }
			],
			neighbors: [null, 'b', null, null]
		},
		{
			planScope: 'test-plan',
			planCellId: 'b',
			districtId: 'd1',
			densityRegionId: 'r0',
			kind: 'center' as const,
			levels: 2,
			corners: [
				{ id: '1', position: [20, 0, 0] as const },
				{ id: '4', position: [40, 0, 0] as const },
				{ id: '5', position: [40, 20, 0] as const },
				{ id: '2', position: [20, 20, 0] as const }
			],
			neighbors: [null, null, null, 'a']
		}
	];
	const all = projectCityDistricts(pair, 0, frame, zeroTaper, 0);
	const onlyBlock = projectCityDistricts(pair, 0, frame, zeroTaper, 0, ['block']);
	const blockMesh = (res: typeof all) => {
		const drawable = required(
			res.drawables.find((d) => d.kind === 'block' && d.role === 'body'),
			'block body'
		);
		if (drawable.shape.kind !== 'mesh') throw Error('Expected mesh');
		return drawable.shape.indices.length;
	};
	// Filtering out the equal-height center neighbor exposes the shared 2-storey wall (+4 triangles = +12 indices).
	expect(blockMesh(onlyBlock)).toBe(blockMesh(all) + 12);
});

test('projects roofs and wall wires on the requested coarse planes', () => {
	const { columns, frame } = example();
	const datumZ = 2;
	const levelHeightM = 15.7;
	const levels = 3;
	const column = {
		...columns[0],
		levels,
		corners: columns[0].corners.map(({ id, position: [x, y] }) => ({
			id,
			position: [x, y, datumZ] as const
		})),
		neighbors: columns[0].neighbors.map(() => null)
	};
	const projected = projectCityDistricts(
		[column],
		datumZ,
		frame,
		undefined,
		0,
		undefined,
		levelHeightM
	);
	const roof = datumZ + levels * levelHeightM;
	expect(projected.focus?.max[2]).toBe(roof);
	for (const role of ['roof', 'block-roof', 'storeys', 'block-storeys'] as const) {
		const wires = required(
			projected.drawables.find((part) => part.role === role)?.strokeSegments,
			role
		);
		const elevations = new Set(wires.filter((_, index) => index % 3 === 2));
		expect(elevations).toEqual(
			new Set(role.endsWith('roof') ? [roof] : [datumZ + levelHeightM, datumZ + 2 * levelHeightM])
		);
	}
});

test('City switches atomically from connected shells and spans to sealed stock boxes', () => {
	const body: CityDrawable = {
		id: 'solid',
		role: 'body',
		shellLayer: 'solid',
		kind: 'block',
		drawn: false,
		levels: 2,
		shape: { kind: 'box', center: [0, 0, 3], size: [2, 2, 6], rotation: 0 },
		color: '--paper',
		finish: 'matte'
	};
	const shell: CityDrawable = { ...body, id: 'shell', shellLayer: 'connected' };
	const box: CityDrawable = { ...body, id: 'box', role: 'block', shellLayer: undefined };
	const link: Drawable = { id: 'skywalk', shape: body.shape, color: '--path', finish: 'matte' };
	const ids = (focus: FocusChoice) =>
		cityPresentation({
			terrain: [],
			envelope: [body, shell, box],
			members: [],
			connections: [link],
			focus,
			peak: 12,
			relief: 0,
			trueScale: true,
			maxProfileScale: 1,
			taper: 0
		})({ width: 100, metersPerPixel: 1, center: [0, 0, 0] })
			.filter(({ visible }) => visible !== false)
			.map(({ id }) => id);
	expect(ids('all')).toEqual(['shell', 'skywalk']);
	expect(ids('center')).toEqual(['box']);
	expect(ids('block')).toEqual(['solid']);
});

test('a visible skywalk keeps both opened façades in transparent focus', () => {
	const stock: CityDrawable = {
		id: 'west-solid',
		role: 'block',
		shellLayer: 'solid',
		kind: 'block',
		drawn: false,
		levels: 2,
		shape: { kind: 'box', center: [0, 0, 3], size: [2, 2, 6], rotation: 0 },
		color: '--paper',
		finish: 'matte'
	};
	const end = (id: string): CityDrawable => ({
		...stock,
		id,
		shellLayer: 'connected',
		role: 'body'
	});
	const envelope = [stock, { ...stock, id: 'east-solid' }, end('west-open'), end('east-open')];
	const connection: Drawable = { id: 'link', shape: stock.shape, color: '--path', finish: 'matte' };
	const visible = (showConnections: boolean) =>
		cityPresentation({
			terrain: [],
			envelope,
			members: [],
			connections: [connection],
			showConnections,
			focus: { readLevel: () => 'transparent' },
			peak: 12,
			relief: 0,
			trueScale: true,
			maxProfileScale: 1,
			taper: 0
		})({ width: 100, metersPerPixel: 1, center: [0, 0, 0] }).filter(
			({ visible }) => visible !== false
		);
	expect(visible(true).map(({ id }) => id)).toEqual(['west-open', 'east-open', 'link']);
	expect(visible(false).map(({ id }) => id)).toEqual(['west-solid', 'east-solid']);
});

test('draws each storey chord on the canonical planes and roofs the last one', () => {
	const grid = TerrainGrid.create({
		seed: 42,
		variant: 'square',
		heightAt: () => 0,
		parameters: { cellSize: 50 },
		site: {
			origin: [0, 0],
			bearing: 0,
			outline: [
				[0, 0],
				[50, 0],
				[50, 50],
				[0, 50]
			]
		}
	});
	const columns = readCityColumns(grid, () => ({ levels: 12, kind: 'detached' }), 12);
	const lattice = createCityLattice(columns, 0, 'box', { levelHeightM: 3, maxLevels: 12 });
	const [roof, chords, guides] = projectStoreyLattice(lattice);
	expect(roof.shape.kind === 'mesh' && roof.shape.indices.length).toBe(6);
	const heights = (segments: readonly number[]) => new Set(segments.filter((_, i) => i % 3 === 2));
	expect(heights(chords.strokeSegments ?? [])).toEqual(
		new Set([3, 6, 9, 12, 15, 18, 21, 24, 27, 33, 36])
	);
	expect(guides.stroke?.width ?? 0).toBeGreaterThan(chords.stroke?.width ?? 0);
	expect(projectStoreyLattice(createCityLattice([], 0))).toEqual([]);
});

test('projects dated city stock on a shared terrain and preserves built geometry across events', () => {
	const seed = 1201;
	const site = createCitySite(undefined, { seed });
	const recipe = { ...defaultCityGrowthRecipe, development: {} };
	const run = createCityGrowth(site, recipe, seed);
	const draw = createCityGrowthProjection(site, run);
	const founded = readCitySnapshot(run);
	const before = draw(founded);
	const after = draw(readCitySnapshot(advanceCityGrowth(run, recipe.endYear)));
	expect(after.length).toBeGreaterThan(before.length);
	expect(after.find(({ id }) => id === 'ground')).toBe(before.find(({ id }) => id === 'ground'));
	const partId = founded.buildings[0].parts[0].id;
	const added = required(
		before.find(({ id }) => id === partId),
		partId
	);
	const retained = required(
		after.find(({ id }) => id === partId),
		partId
	);
	expect(retained.shape).toBe(added.shape);
	expect(retained.color).not.toBe(added.color);
	expect(new Set(after.map(({ id }) => id)).size).toBe(after.length);
});
