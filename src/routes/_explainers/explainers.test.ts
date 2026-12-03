// A chapter's explainers are data plus three scene builders. These tests keep the copy short,
// the named library entries real, and every scene small, cloneable and reproducible, which a
// reader would otherwise meet as a broken row or a stalled page.
import { expect, test } from 'bun:test';
import { defaults } from '../../config/explainers';
import { explainers as city } from '../city/explainers';
import { createCityScenes } from '../city/explainer-scenes';
import { explainers as landscape } from '../landscape/explainers';
import { createLandscapeScenes } from '../landscape/explainer-scenes';
import { openExplainers } from './client';
import { createReach, readReachMargin } from './reach';
import { measureScene, produceScenes } from './serve';
import {
	composeScene,
	defineExplainers,
	type Explainers,
	type ExplainerScene,
	type ExplainerScenes
} from './types';
import { packScene, unpackScene, type ExplainerReply } from './wire';

const chapters: { name: string; explainers: Explainers; createScenes: () => ExplainerScenes }[] = [
	{ name: 'landscape', explainers: landscape, createScenes: createLandscapeScenes },
	{ name: 'city', explainers: city, createScenes: createCityScenes }
];

const words = (text: string) => text.trim().split(/\s+/).length;

function fingerprint({ layers, data }: ExplainerScene) {
	const parts = Object.entries(layers).map(([name, drawables]) => [
		name,
		drawables.map(({ id, shape, strokeSegments }) => {
			const numbers = shape.kind === 'mesh' ? [...shape.positions, ...shape.indices] : [];
			let sum = 0;
			for (const value of numbers) sum = (sum * 31 + value) % 1_000_003;
			return [id, numbers.length, strokeSegments?.length ?? 0, sum];
		})
	]);
	return JSON.stringify([parts, data]);
}

/** A close and a wide framing, in meters and meters per CSS pixel. */
const viewports = [
	{ width: 700, metersPerPixel: 1.2, center: [0, 0, 0] },
	{ width: 6000, metersPerPixel: 10, center: [0, 0, 0] }
] as const;

for (const { name, explainers, createScenes } of chapters) {
	test(`${name} declares three short explainers with one scene each`, () => {
		expect(explainers.items).toHaveLength(3);
		expect(Object.keys(createScenes())).toEqual(explainers.items.map(({ id }) => id));
		for (const { title, text, label, modules } of explainers.items) {
			expect(words(title)).toBeLessThanOrEqual(defaults.explainerMaxTitleWords);
			expect(words(text)).toBeLessThanOrEqual(defaults.explainerMaxWords);
			expect(label.length).toBeGreaterThan(0);
			expect(modules.length).toBeGreaterThanOrEqual(2);
			expect(modules.length).toBeLessThanOrEqual(3);
		}
	});

	test(`${name} names library modules and entries that exist`, async () => {
		for (const { module, entry, role } of explainers.items.flatMap(({ modules }) => modules)) {
			const index = Bun.file(new URL(`../../lib/${module}/index.ts`, import.meta.url));
			expect(await index.exists(), module).toBe(true);
			const [root] = entry.split('.');
			expect(await index.text(), `${module} exports ${root}`).toMatch(new RegExp(`\\b${root}\\b`));
			expect(words(role)).toBeLessThanOrEqual(8);
		}
	});

	test(`${name} scenes stay within budget, survive the worker boundary and repeat`, () => {
		const first = createScenes();
		const second = createScenes();
		for (const item of explainers.items) {
			const scene = first[item.id]();
			const { drawables, triangles, fields } = measureScene(scene);
			expect(drawables).toBeGreaterThan(0);
			expect(drawables).toBeLessThanOrEqual(defaults.explainerMaxDrawables);
			expect(triangles).toBeGreaterThan(0);
			expect(triangles).toBeLessThanOrEqual(defaults.explainerMaxTriangles);
			expect(fields).toBeLessThanOrEqual(defaults.explainerMaxTerrainFields);

			const packed = packScene(scene);
			const received = unpackScene(structuredClone(packed.scene, { transfer: packed.transfer }));
			expect(fingerprint(received)).toBe(fingerprint(scene));
			expect(fingerprint(second[item.id]())).toBe(fingerprint(scene));

			// A scene sends only what its picture draws: nothing arrives to stay hidden.
			const stage = composeScene(item, received);
			expect(stage.drawables).toHaveLength(drawables);
			for (const viewport of viewports) {
				const styled = stage.presentation?.(viewport) ?? stage.drawables;
				expect(styled.filter(({ visible }) => visible === false)).toEqual([]);
			}
			expect(stage.view).toBe(item.view);
			expect(stage.label).toBe(item.label);
		}
	});
}

test('rejects a chapter that repeats an explainer id', () => {
	const [first, , third] = landscape.items;
	expect(() => defineExplainers({ ...landscape, items: [first, first, third] })).toThrow(
		RangeError
	);
});

test('the budget holds for drawables, triangles and terrain fields', () => {
	const scene: ExplainerScene = createLandscapeScenes().ground();
	const [ground] = scene.layers.ground;
	const field = ground.terrainField;
	if (!field || ground.shape.kind !== 'mesh') throw new Error('Expected sampled mesh ground');
	expect(measureScene(scene).fields).toBe(1);
	// The same field under two drawables is one field; a second set of samples is another.
	expect(measureScene({ layers: { twice: [ground, ground] } }).fields).toBe(1);
	const other = { ...ground, terrainField: { ...field, samples: field.samples.slice() } };
	expect(() => measureScene({ layers: { two: [ground, other] } })).toThrow(/1 fields, not 2/);

	const copies = Math.ceil(defaults.explainerMaxTriangles / (ground.shape.indices.length / 3)) + 1;
	expect(copies).toBeLessThanOrEqual(defaults.explainerMaxDrawables);
	expect(() =>
		measureScene({ layers: { heavy: Array<typeof ground>(copies).fill(ground) } })
	).toThrow(/triangles/);
	const crowd = Array<typeof ground>(defaults.explainerMaxDrawables + 1).fill({
		...ground,
		shape: { kind: 'mesh', positions: [], indices: [] }
	});
	expect(() => measureScene({ layers: { crowd } })).toThrow(/drawables/);
});

test('a scene that throws or exceeds the budget fails alone', () => {
	const scene: ExplainerScene = createLandscapeScenes().ground();
	const crowded = {
		layers: {
			copies: Array.from(
				{ length: defaults.explainerMaxDrawables + 1 },
				() => scene.layers.ground[0]
			)
		}
	};
	const replies: ExplainerReply[] = [];
	produceScenes(
		{
			broken: () => {
				throw new Error('No valley');
			},
			crowded: () => crowded,
			fine: () => scene
		},
		(reply) => replies.push(reply)
	);
	expect(replies.map(({ kind, id }) => [kind, id])).toEqual([
		['error', 'broken'],
		['error', 'crowded'],
		['scene', 'fine']
	]);
	expect(replies[0]).toMatchObject({ message: 'No valley' });
});

function openReach() {
	const log: string[] = [];
	const pending: (() => void)[] = [];
	const reach = createReach(
		{
			request(run) {
				pending.push(run);
				return () => {
					pending.splice(pending.indexOf(run), 1);
					log.push('withdrawn');
				};
			}
		},
		{
			start: () => log.push('start'),
			onNear: (near) => log.push(near ? 'near' : 'far'),
			onWaiting: (waiting) => log.push(waiting ? 'waiting' : 'settled')
		}
	);
	return { reach, log, pending, idle: () => pending.shift()?.() };
}

test('the scenes start once, when the page is idle and still within reach', () => {
	const { reach, log, pending, idle } = openReach();
	reach.setNear(true);
	reach.setNear(true);
	expect(pending).toHaveLength(1);
	expect(log).toEqual(['waiting']);
	idle();
	expect(log).toEqual(['waiting', 'settled', 'start', 'near']);
	reach.setNear(false);
	reach.setNear(true);
	expect(log.slice(4)).toEqual(['far', 'near']);
	expect(pending).toHaveLength(0);
});

test('leaving before the idle call withdraws it, and coming back asks again', () => {
	const { reach, log, pending, idle } = openReach();
	reach.setNear(true);
	reach.setNear(false);
	expect(pending).toHaveLength(0);
	expect(log).toEqual(['waiting', 'withdrawn', 'settled']);
	reach.setNear(true);
	expect(pending).toHaveLength(1);
	idle();
	expect(log.slice(3)).toEqual(['waiting', 'settled', 'start', 'near']);
});

test('an idle call that still runs after the reader left opens nothing', () => {
	const { reach, log, pending } = openReach();
	reach.setNear(true);
	const [late] = pending;
	reach.setNear(false);
	late();
	expect(log).not.toContain('start');
	reach.setNear(true);
	expect(pending).toHaveLength(1);
});

test('the reach is a share of the viewport height in pixels', () => {
	expect(readReachMargin(844, 1)).toBe('844px 0px');
	expect(readReachMargin(900, 0.5)).toBe('450px 0px');
});

class TestWorker extends EventTarget {
	terminated = false;
	posted = 0;

	postMessage() {
		this.posted++;
	}

	terminate() {
		this.terminated = true;
	}

	reply(data: ExplainerReply) {
		this.dispatchEvent(new MessageEvent('message', { data }));
	}

	crash(message: string) {
		const event = Object.assign(new Event('error', { cancelable: true }), { message });
		this.dispatchEvent(event);
		return event.defaultPrevented;
	}
}

function openTest(ids: readonly string[]) {
	const worker = new TestWorker();
	const received: [string, string][] = [];
	const client = openExplainers(
		() => worker as unknown as Worker,
		ids,
		(id, scene) => received.push([id, scene instanceof Error ? scene.message : 'scene'])
	);
	return { worker, received, client };
}

const empty = { layers: {} };

test('the client posts nothing and closes the worker after the last scene', () => {
	const { worker, received } = openTest(['a', 'b']);
	worker.reply({ kind: 'scene', id: 'a', scene: empty });
	expect(worker.terminated).toBe(false);
	worker.reply({ kind: 'error', id: 'b', message: 'Too large' });
	expect(received).toEqual([
		['a', 'scene'],
		['b', 'Too large']
	]);
	expect(worker.terminated).toBe(true);
	expect(worker.posted).toBe(0);
	worker.reply({ kind: 'scene', id: 'a', scene: empty });
	expect(received).toHaveLength(2);
});

test('a worker that stops early fails only the scenes still missing', () => {
	const { worker, received } = openTest(['a', 'b', 'c']);
	worker.reply({ kind: 'scene', id: 'a', scene: empty });
	expect(worker.crash('Out of memory')).toBe(true);
	expect(received).toEqual([
		['a', 'scene'],
		['b', 'Out of memory'],
		['c', 'Out of memory']
	]);
	expect(worker.terminated).toBe(true);
});

test('closing the client drops scenes that have not arrived', () => {
	const { worker, received, client } = openTest(['a']);
	client.close();
	worker.reply({ kind: 'scene', id: 'a', scene: empty });
	expect(received).toEqual([]);
	expect(worker.terminated).toBe(true);
});

test('the city isolates a wet ground grid, six parcel cells, and over 100 storeys', () => {
	const scenes = createCityScenes();
	const grid = scenes.grid();
	expect(grid.data.wet).toBeGreaterThan(0);
	expect(grid.data.cells).toBeGreaterThan(grid.data.wet);
	expect(grid.layers.grid.map(({ id }) => id)).toEqual(['dry-plan', 'water-plan']);

	const parcels = scenes.parcels();
	expect(parcels.data).toMatchObject({ cells: 6, merged: 1, seamReserved: false });
	expect(parcels.data.subdivided).toBeGreaterThan(4);
	expect(parcels.layers.parcels.map(({ id }) => id)).toEqual([
		'parcel-ground',
		'pedestrian-lanes',
		'holding-outlines',
		'larger-holdings'
	]);

	const lattice = scenes.lattice();
	expect(Math.min(...lattice.data.storeys)).toBe(1);
	expect(Math.max(...lattice.data.storeys)).toBeGreaterThan(100);
	expect(lattice.data.bays).toBe(lattice.data.storeys.reduce((sum, count) => sum + count, 0));
});
