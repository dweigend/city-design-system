import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { TerrainGrid } from '../../domain/terrain-grid';
import { Valley } from '../../domain/valley';
import { reachFrame, windowFrame } from './frame';
import { sectionCutsByStation } from './sections';
import { waterSurface } from './water';
import { waterUnion } from './water-union';
import {
	createValleyProjector,
	projectValley,
	projectValleyWindow,
	projectValleyRelief,
	projectDrainageGrid,
	readValleyKpis,
	valleyTriangleBudget
} from './index';

test('frames the regional reach as a cut block within the triangle budget', () => {
	const valley = Valley.create({ seed: 1201 });
	const { object, heightScale, drawables, triangleCount } = projectValley(valley);
	expect(object.footprint.width).toBeGreaterThanOrEqual(8000);
	expect(object.footprint.width).toBeLessThan(8200);
	expect(object.footprint.depth).toBe(4000);
	expect(heightScale).toBe(14);
	expect(object.slots).toEqual([
		'ground',
		'earth',
		'limestone',
		'sandstone',
		'humus',
		'water',
		'water-section'
	]);
	expect(drawables[0].finish).toBe('terrain');
	expect(drawables.slice(1).every(({ finish }) => finish === 'matte')).toBe(true);
	expect(triangleCount).toBeLessThanOrEqual(valleyTriangleBudget);
	expect(drawables[0].shape).toBe(object.parts[0].shape);
});

test('joins four sediment bands to the ground and base around all four cut faces', () => {
	const { object, drawables } = projectValley(
		Valley.create({ seed: 42, parameters: { relief: 1 } })
	);
	const [ground, earth, limestone, sandstone, humus] = object.parts.map(({ shape }) => {
		if (shape.kind !== 'mesh') throw new Error('Expected mesh');
		return shape.positions;
	});
	const groundPoints = new Set<string>();
	for (let i = 0; i < ground.length; i += 3) groundPoints.add(ground.slice(i, i + 3).join());
	const { width, depth } = object.footprint;
	const faces = new Set<string>();
	for (let i = 0; i < humus.length; i += 6) {
		const top = humus.slice(i, i + 3);
		const [x, y] = top;
		if (x === -width / 2 && Math.abs(y) < depth / 2) faces.add('west');
		if (x === width / 2 && Math.abs(y) < depth / 2) faces.add('east');
		if (y === -depth / 2 && Math.abs(x) < width / 2) faces.add('south');
		if (y === depth / 2 && Math.abs(x) < width / 2) faces.add('north');
		expect(groundPoints.has(top.join())).toBe(true);
		expect(humus.slice(i + 3, i + 6)).toEqual(sandstone.slice(i, i + 3));
		expect(sandstone.slice(i + 3, i + 6)).toEqual(limestone.slice(i, i + 3));
		expect(limestone.slice(i + 3, i + 6)).toEqual(earth.slice(i + 3, i + 6));
		expect(earth[i + 8]).toBe(earth[2]);
		expect(earth[i + 5]).toBeLessThan(limestone[i + 2]);
		expect(limestone[i + 2]).toBeLessThan(sandstone[i + 2]);
		expect(sandstone[i + 2]).toBeLessThan(top[2]);
	}
	expect(faces.size).toBe(4);
	expect(drawables.slice(1, 5).map(({ color }) => color)).toEqual([
		'--sediment-bedrock',
		'--sediment-limestone',
		'--sediment-sandstone',
		'--sediment-humus'
	]);
});

test('reserves triangles for cut layers when runoff inserts extra terrain sections', () => {
	const valley = Valley.create({
		seed: 2 ** 32 - 1,
		parameters: { relief: 0, runoff: 1.5, sinuosity: 1.28 }
	});
	expect(projectValley(valley).triangleCount).toBeLessThanOrEqual(valleyTriangleBudget);
});

test('applies one scale to bed, water and cut sides, keeping XY fixed', () => {
	const valley = Valley.create({ seed: 1201 });
	const natural = projectValley(valley, 1);
	const exaggerated = projectValley(valley, 8);
	for (const [index, { shape }] of natural.object.parts.entries()) {
		const raised = exaggerated.object.parts[index].shape;
		if (shape.kind !== 'mesh' || raised.kind !== 'mesh') throw new Error('Expected mesh');
		expect(raised.indices).toEqual(shape.indices);
		for (const [component, value] of shape.positions.entries()) {
			expect(raised.positions[component]).toBeCloseTo(value * (component % 3 === 2 ? 8 : 1), 9);
		}
	}
	expect(() => projectValley(valley, 0)).toThrow(RangeError);
});

test('keeps slender tributaries legible with a blue minimum-width stroke', () => {
	const valley = Valley.create({ seed: 424242, parameters: { relief: 1 } });
	const { drawables } = projectValley(valley);
	const water = drawables.find(({ id }) => id === 'river');
	expect(water?.stroke).toEqual({ color: '--river-water', width: 2.2, opacity: 1 });
	expect(water?.strokeSegments?.length).toBeGreaterThan(0);
	expect((water?.strokeSegments?.length ?? 0) % 6).toBe(0);
});

test('returns the terrain draping adapter and renders terrain for an empty plan', () => {
	const valley = Valley.create({ seed: 1201 });
	const window = { origin: [0, 0], bearing: 0, length: 600, width: 400 } as const;
	const terrain = projectValleyWindow(valley, window, 1);
	const grid = TerrainGrid.create({
		seed: 1201,
		site: window,
		variant: 'square',
		heightAt: () => 0,
		parameters: { cellSize: 60 }
	});
	expect(terrain.projectPlan(grid).drawables).toHaveLength(1);
	expect(terrain.projectPlan(TerrainGrid.select(grid, [])).drawables).toEqual([]);
	expect(terrain.drawables.length).toBeGreaterThan(0);
});

function waterArea(shape: { positions: readonly number[]; indices: readonly number[] }) {
	let area = 0;
	const p = shape.positions;
	for (let i = 0; i < shape.indices.length; i += 3) {
		const [a, b, c] = shape.indices.slice(i, i + 3).map((index) => index * 3);
		area += ((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1])) / 2;
	}
	return area;
}

function wetIntervals(
	valley: Valley,
	toWorld: (x: number, y: number) => [number, number],
	x: number
) {
	let count = 0;
	let wet = false;
	for (let y = -3990; y <= 3990; y += 20) {
		const now = valley.sampleGround(...toWorld(x, y)).bank < 0;
		if (now && !wet) count++;
		wet = now;
	}
	return count;
}

test('covers every wet area of a reversed or crosswise window with upward water', () => {
	const valley = Valley.create({ seed: 1201, parameters: { relief: 1, runoff: 1.5 } });
	const bearing = valley.course.bearing;
	const windows = [bearing + Math.PI, bearing + Math.PI / 2].map((angle) => ({
		origin: [0, 0] as const,
		bearing: angle,
		length: 2400,
		width: 8000
	}));
	for (const window of windows) {
		const { object } = projectValleyWindow(valley, window, 2);
		const water = object.parts.find(({ slot }) => slot === 'water')?.shape;
		if (water?.kind !== 'mesh') throw new Error('Expected a water mesh');
		const [fx, fy] = [Math.cos(window.bearing), Math.sin(window.bearing)];
		const toWorld = (x: number, y: number): [number, number] => [x * fx - y * fy, x * fy + y * fx];
		let wet = 0;
		let samples = 0;
		for (let x = -1190; x <= 1190; x += 20) {
			for (let y = -3990; y <= 3990; y += 20) {
				samples++;
				if (valley.sampleGround(...toWorld(x, y)).bank < 0) wet++;
			}
		}
		const expected = (wet / samples) * window.length * window.width;
		expect(waterArea(water)).toBeGreaterThan(0.8 * expected);
		expect(waterArea(water)).toBeLessThan(1.2 * expected);
	}
	const crosswise = windows[1];
	const [fx, fy] = [Math.cos(crosswise.bearing), Math.sin(crosswise.bearing)];
	const rows = [-900, -450, 0, 450, 900].map((x) =>
		wetIntervals(valley, (u, v) => [u * fx - v * fy, u * fy + v * fx], x)
	);
	expect(Math.max(...rows)).toBeGreaterThan(1);
});

test('inserts both banks and bed samples for three streams between raster rows', () => {
	const [before, cuts, after] = sectionCutsByStation(
		[-180, 7, 99].map((y) => [
			[4, y, 2],
			[20, y, 1],
			[20, y + 4.8, 1],
			[4, y + 4.8, 2]
		]),
		[0, 12, 24]
	);
	expect(before).toHaveLength(0);
	expect(after).toHaveLength(0);
	expect(cuts.filter(({ bank }) => bank)).toHaveLength(6);
	expect(cuts.filter(({ bank }) => !bank).map(({ across }) => Math.round(across))).toEqual([
		-178, 9, 101
	]);
	expect(cuts.every(({ water }) => water === 1.5)).toBe(true);
});

test('keeps the regional display corners and their slope probes inside the solve', () => {
	for (const [seed, sinuosity] of [
		[1201, 1.15],
		[42, 1.04],
		[424242, 1.28]
	]) {
		const frame = reachFrame(Valley.create({ seed, parameters: { sinuosity, relief: 1 } }), 4000);
		for (const x of [-frame.length / 2, frame.length / 2]) {
			for (const y of [-2000, 2000]) {
				const [u, v] = frame.toWorld(x, y);
				expect(Math.max(Math.abs(u), Math.abs(v)) + 2.5).toBeLessThanOrEqual(6000);
			}
		}
	}
});

test('covers a sampled channel point at a curved reach join', () => {
	const valley = Valley.create({ seed: 1201, parameters: { relief: 1, runoff: 1.5 } });
	const world = [-1055, 1885] as const;
	expect(valley.sampleGround(...world).bank).toBeLessThan(0);
	const window = { origin: [0, 0], bearing: 0, length: 4000, width: 4000 } as const;
	const { drawables, toLocal } = projectValleyWindow(valley, window, 1);
	const mesh = drawables.find(({ id }) => id === 'river')?.shape;
	expect(mesh?.kind).toBe('mesh');
	if (mesh?.kind !== 'mesh') throw new Error('Expected water mesh');
	const [x, y] = toLocal(...world);
	const { positions, indices } = mesh;
	function side(a: number, b: number) {
		const [u, v] = positions.slice(a * 3, a * 3 + 2);
		const [p, q] = positions.slice(b * 3, b * 3 + 2);
		return (p - u) * (y - v) - (q - v) * (x - u);
	}
	let covered = false;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = indices.slice(i, i + 3);
		if (side(a, b) >= 0 && side(b, c) >= 0 && side(c, a) >= 0) {
			covered = true;
			break;
		}
	}
	expect(covered).toBe(true);
});

test('welds a sloped right-angle channel join at one shared elevation', () => {
	const stations = (
		[
			[-100, 0, 10],
			[0, 0, 5],
			[0, 100, 0]
		] as const
	).map(([x, y, water]) => ({ xy: [x, y] as const, water, width: 20, depth: 2, discharge: 1 }));
	const valley = {
		...Valley.create({ seed: 1201 }),
		lakes: [],
		reaches: [{ id: 1, trunk: true, downstream: null, stations }]
	};
	const frame = windowFrame(valley, { origin: [0, 0], bearing: 0, length: 250, width: 250 });
	const { surface } = waterSurface(valley, frame, 250, 1);
	const heights = surface.positions.flatMap((x, i) =>
		i % 3 === 0 && Math.abs(x) < 1e-8 && Math.abs(surface.positions[i + 1] - 10) < 1e-8
			? [surface.positions[i + 2]]
			: []
	);
	expect(heights).toEqual([5]);
});

test('draws a dry crop as ground and earth without empty water meshes', () => {
	const valley = Valley.create({ seed: 1201 });
	const { drawables, triangleCount } = projectValleyWindow(
		valley,
		{ origin: [3500, 0], bearing: 0, length: 120, width: 120 },
		1
	);
	expect(drawables.map(({ id }) => id)).toEqual(['ground', 'earth']);
	expect(triangleCount).toBeGreaterThan(0);
});

function joinRaisedWaterSeam(edge: readonly Vec3[]) {
	const union = waterUnion();
	union([
		[0, -1, 0],
		[1, 0, 1],
		[0, 0, 0]
	]);
	union([
		[2, -1, 0],
		[2, 0, 0],
		[1, 0, 1]
	]);
	return union([...edge, [2, 1, 0], [0, 1, 0]])[0];
}

test.each([
	[
		'inserts a missing vertex',
		[
			[0, 0, 0],
			[2, 0, 0]
		]
	],
	[
		'raises an existing collinear vertex',
		[
			[0, 0, 0],
			[1, 0, 0],
			[2, 0, 0]
		]
	]
] as const)('water seam %s and marks the face for interior fanning', (_, edge) => {
	const joined = joinRaisedWaterSeam(edge);
	expect(joined.split).toBe(true);
	expect(joined.polygon.slice(0, 3)).toEqual([
		[0, 0, 0],
		[1, 0, 1],
		[2, 0, 0]
	]);
});

test('reuses raster samples across runoff with detached output and exact replay', () => {
	const project = createValleyProjector();
	for (const [seed, relief] of [
		[1201, 0],
		[42, 1]
	]) {
		const catchment = Valley.createCatchment({ seed, parameters: { relief } });
		const previous = project(catchment.create());
		const field = previous.drawables.find(({ terrainField }) => terrainField)?.terrainField;
		if (!field) throw new Error('Expected the projected raster');
		// Uploaded texels are mutable and may be transferred by a worker.
		field.samples.fill(NaN);
		const changed = catchment.create(1.5);
		const cached = project(changed);
		const fresh = projectValley(changed);
		expect(cached.reach).toBe(previous.reach);
		expect(cached).toEqual(fresh);
		const kpis = readValleyKpis(cached);
		expect(kpis.reliefM).toBeGreaterThan(0);
		expect(kpis.waterShare).toBeGreaterThan(0);
		expect(kpis.waterShare).toBeLessThan(1);
		if (relief === 0) expect(kpis.lakeArea).toBe(0);
		else expect(kpis.lakeArea).toBeGreaterThan(0);
		expect(project(catchment.create())).toEqual(projectValley(catchment.create()));
	}
});

test('samples the full raster when either valley lacks runoff influence metadata', () => {
	const catchment = Valley.createCatchment({ seed: 1201 });
	const initial = catchment.create();
	const base = { ...catchment.create(1.5) };
	delete base.hasRunoffInfluence;
	const legacy: Valley = {
		...base,
		sampleTerrain(x, y) {
			const sample = base.sampleTerrain(x, y);
			// A dry node can change when a caller supplies its own terrain sampler.
			return { ...sample, height: sample.height + 1 };
		}
	};
	const project = createValleyProjector();
	project(initial);
	const fresh = projectValley(legacy);
	expect(project(legacy)).toEqual(fresh);
	expect(project(legacy)).toEqual(fresh);
	expect(project(initial)).toEqual(projectValley(initial));
});

test('re-samples influenced nodes when distinct valley snapshots share one prototype method', () => {
	const base = Valley.create({ seed: 1201 });
	const hasRunoffInfluence = () => true;
	const valleyAtHeight = (height: number): Valley => ({
		...base,
		hasRunoffInfluence,
		sampleTerrain: (x, y) => ({ ...base.sampleTerrain(x, y), height })
	});
	const [first, second] = [1, 2].map(valleyAtHeight);
	const project = createValleyProjector();
	expect(project(first)).toEqual(projectValley(first));
	expect(project(second)).toEqual(projectValley(second));
});

test('projects dry relief independently, with metric contours and a single terrain field', () => {
	const drawables = projectValleyRelief(
		(x, y) => (x + y) / 10,
		{
			origin: [0, 0],
			bearing: 0,
			length: 200,
			width: 120
		},
		2
	);
	expect(drawables.map(({ id }) => id)).toEqual(['ground', 'earth']);
	const [ground] = drawables;
	expect(ground.heightScale).toBe(2);
	expect(ground.terrainField?.width).toBe(200);
	if (ground.shape.kind !== 'mesh') throw new Error('Expected sampled terrain');
	expect(ground.shape.positions.slice(0, 3)).toEqual([-100, -60, -32]);
});

test('draws the receiver network with wider strokes below the confluence', () => {
	const drawables = projectDrainageGrid(
		[4, 3, 0, 3, 4, 9, 6, 1, 6, 9, 9, 7, 2, 7, 9, 9, 8, 3, 8, 9, 9, 9, 6, 9, 9],
		100
	);
	const [bed, runoff, channels] = drawables;
	expect(bed.shape.kind === 'mesh' && bed.shape.indices.length / 3).toBe(32);
	expect(runoff.id).toBe('runoff');
	expect(channels.id).toBe('channels');
	expect(channels.stroke?.width ?? 0).toBeGreaterThan(runoff.stroke?.width ?? 0);
});

test('a stratified window adds all four exposed sediment bands to the local cut', () => {
	const valley = Valley.create({ seed: 42 });
	const window = {
		origin: [0, 0] as const,
		bearing: valley.course.bearing,
		length: 900,
		width: 650
	};
	const slice = projectValleyWindow(valley, window, 2, { stratified: true, cutDepthM: 40 });
	expect(slice.drawables.map(({ id }) => id)).toEqual([
		'ground',
		'earth',
		'limestone',
		'sandstone',
		'humus',
		'river',
		'river-cut'
	]);
	expect(slice.triangleCount).toBeLessThan(valleyTriangleBudget);
	const [ground, earth] = slice.object.parts;
	if (ground.shape.kind !== 'mesh' || earth.shape.kind !== 'mesh')
		throw new Error('Expected cut meshes');
	const base = (positions: readonly number[]) =>
		Math.min(...positions.filter((_, i) => i % 3 === 2));
	expect(base(ground.shape.positions) - base(earth.shape.positions)).toBeCloseTo(80);
});

function regionalWindow(valley: Valley) {
	const frame = reachFrame(valley, 4000);
	const origin = frame.toWorld(0, 0);
	const ahead = frame.toWorld(1, 0);
	const bearing = Math.atan2(ahead[1] - origin[1], ahead[0] - origin[0]);
	return { frame, window: { origin, bearing, length: frame.length, width: 4000 } };
}

function steepestDrySlope({ samples }: { samples: Float32Array }, beyondBankM: number) {
	let steepest = 0;
	for (let i = 0; i < samples.length; i += 4)
		if (samples[i + 3] > beyondBankM)
			steepest = Math.max(steepest, Math.hypot(samples[i + 1], samples[i + 2]));
	return steepest;
}

test.each([
	[1201, {}, 0.5, 0],
	[42, { relief: 1 }, 1, 0.9]
] as const)(
	'generalizes regional relief of seed %i with water and beds unchanged',
	(seed, parameters, atMost, atLeast) => {
		const valley = Valley.create({ seed, parameters });
		const { window } = regionalWindow(valley);
		const shown = required(projectValley(valley).drawables[0].terrainField, 'regional field');
		const exact = required(
			projectValleyWindow(valley, window, 14).drawables[0].terrainField,
			'exact field'
		);
		const ratio = steepestDrySlope(shown, 110) / steepestDrySlope(exact, 110);
		expect(ratio).toBeLessThanOrEqual(atMost);
		expect(ratio).toBeGreaterThanOrEqual(atLeast);
		for (let i = 0; i < shown.samples.length; i += 4)
			if (shown.samples[i + 3] <= 0) expect(shown.samples[i]).toBe(exact.samples[i]);
	}
);

test.each([
	[1201, { sinuosity: 1.28 }],
	[7, { relief: 1 }]
] as const)(
	'keeps generalized dry ground of seed %i above the solved water',
	(seed, parameters) => {
		const valley = Valley.create({ seed, parameters });
		const { frame } = regionalWindow(valley);
		const { object, heightScale } = projectValley(valley);
		const ground = object.parts[0].shape;
		if (ground.kind !== 'mesh') throw new Error('Expected a ground mesh');
		let lowest = Infinity;
		for (let i = 0; i < ground.positions.length; i += 3) {
			const sample = frame.sample(ground.positions[i], ground.positions[i + 1]);
			if (sample.bank > 1e-6)
				lowest = Math.min(lowest, ground.positions[i + 2] / heightScale - sample.water);
		}
		expect(lowest).toBeGreaterThanOrEqual(-1e-9);
	}
);
