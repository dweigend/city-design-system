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

/** A city scene grows a whole settlement twice; the default five seconds are too short. */
const sceneTimeoutMs = 60_000;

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

	test(
		`${name} scenes stay within budget, survive the worker boundary and repeat`,
		() => {
			const first = createScenes();
			const second = createScenes();
			for (const item of explainers.items) {
				const scene = first[item.id]();
				const { drawables, triangles } = measureScene(scene);
				expect(drawables).toBeGreaterThan(0);
				expect(triangles).toBeGreaterThan(0);

				const packed = packScene(scene);
				const received = unpackScene(structuredClone(packed.scene, { transfer: packed.transfer }));
				expect(fingerprint(received)).toBe(fingerprint(scene));
				expect(fingerprint(second[item.id]())).toBe(fingerprint(scene));

				const stage = composeScene(item, received);
				expect(stage.drawables).toHaveLength(drawables);
				expect(stage.view).toBe(item.view);
				expect(stage.label).toBe(item.label);
			}
		},
		sceneTimeoutMs
	);
}

test('rejects a chapter that repeats an explainer id', () => {
	const [first, , third] = landscape.items;
	expect(() => defineExplainers({ ...landscape, items: [first, first, third] })).toThrow(
		RangeError
	);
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
