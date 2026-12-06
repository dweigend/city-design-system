import { expect, test } from 'bun:test';
import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, Mesh } from 'three/webgpu';
import { PlaceableObject } from '../../core/object';
import type { Drawable } from '../surface';
import { sortTranslucent } from './batch';
import { withHeadlessStage } from './stage.test-fixture';

const boxes = PlaceableObject.create({
	id: 'repeated',
	slots: ['wall'],
	parts: [8, 12].map((x) => ({
		id: String(x),
		slot: 'wall',
		shape: { kind: 'box', center: [x, 0, 2], size: [2, 2, 4], rotation: 0 }
	})),
	footprint: { width: 6, depth: 2 },
	anchors: []
});
const parts = boxes.parts.map(({ id, shape }): Drawable => ({
	id,
	shape,
	color: '--ink',
	finish: 'matte'
}));

test('repeated opaque geometry shares an instanced fill and keeps separate storage rows', async () => {
	let packets: InstancedBufferGeometry[] = [];
	await withHeadlessStage(
		({ stage, canvas, draw }) => {
			stage.show(parts);
			draw();
			const [template] = packets.filter((geometry) => geometry.instanceCount === 2);
			expect(template).toBeDefined();
			expect(Array.from(template.getAttribute('aPartIndex').array)).toEqual([1, 2]);
			expect(Array.from(template.getAttribute('aTemplateOrigin').array)).toEqual([
				8, 0, 2, 12, 0, 2
			]);
			expect(canvas.dataset.stageTemplates).toBe('1');
			expect(canvas.dataset.stageInstances).toBe('2');
			expect(Number(canvas.dataset.stageInstanceBytes)).toBeGreaterThan(0);

			const builds = stage.read().geometryBuildCount;
			stage.setDisplay('transparency');
			draw();
			const alpha = packets.filter((geometry) => geometry.instanceCount === 1);
			expect(alpha).toHaveLength(2);
			for (const view of alpha)
				expect(view.getAttribute('position')).toBe(template.getAttribute('position'));
			expect(stage.read().geometryBuildCount).toBe(builds);

			stage.setDisplay('normal');
			stage.show(parts.slice(1));
			draw();
			expect(canvas.dataset.stageInstances).toBe('0');
			expect(stage.read().drawableCount).toBe(1);
		},
		{
			render(scene) {
				packets = [];
				scene.traverseVisible((node) => {
					if (
						node instanceof Mesh &&
						node.geometry instanceof BufferGeometry &&
						node.geometry instanceof InstancedBufferGeometry &&
						node.geometry.hasAttribute('aTemplateOrigin')
					)
						packets.push(node.geometry);
				});
			}
		}
	);
});

test('interleaved templates keep original equal-depth order in transparency', async () => {
	const boxes = PlaceableObject.create({
		id: 'interleaved',
		slots: ['wall'],
		parts: [2, 4, 2].map((width, index) => ({
			id: String(index + 1),
			slot: 'wall',
			shape: { kind: 'box', center: [8, 8, 2], size: [width, 2, 4], rotation: 0 }
		})),
		footprint: { width: 4, depth: 2 },
		anchors: []
	});
	const drawables = boxes.parts.map(({ id, shape }): Drawable => ({
		id,
		shape,
		color: '--paper',
		finish: 'matte'
	}));
	const readOrder = async (instanced: boolean) => {
		let rows: number[] = [];
		await withHeadlessStage(
			({ stage, canvas, draw }) => {
				stage.setView('plan');
				stage.setDisplay('transparency');
				stage.show(
					instanced
						? drawables
						: drawables.map((part) => ({
								...part,
								shape: { ...part.shape }
							}))
				);
				draw();
				expect(canvas.dataset.stageTemplates).toBe(instanced ? '1' : '0');
			},
			{
				render(scene) {
					const fills: Mesh[] = [];
					scene.traverseVisible((object) => {
						if (
							object instanceof Mesh &&
							object.material.transparent &&
							object.geometry.hasAttribute('aPartIndex')
						)
							fills.push(object);
					});
					rows = fills
						.map((object) => ({
							object,
							id: object.id,
							groupOrder: 0,
							renderOrder: object.renderOrder,
							z: 0
						}))
						.sort(sortTranslucent)
						.map(({ object: { geometry } }) => {
							const first = geometry.index?.getX(geometry.drawRange.start) ?? 0;
							return geometry
								.getAttribute('aPartIndex')
								.getX(geometry instanceof InstancedBufferGeometry ? 0 : first);
						});
				}
			}
		);
		return rows;
	};
	expect(await readOrder(false)).toEqual([1, 2, 3]);
	expect(await readOrder(true)).toEqual([1, 2, 3]);
});

test('disposing a transparency-first batch releases every uploaded instance buffer', async () => {
	const live = new Set<BufferAttribute>();
	const rendered = new WeakSet<BufferGeometry>();
	const releaseCounts = new Map<BufferAttribute, number>();
	await withHeadlessStage(
		({ stage, draw }) => {
			stage.setDisplay('transparency');
			stage.show(parts);
			draw();
			// Two views each have two local buffers and share position, normal and index.
			expect(live.size).toBe(7);
			stage.show([]);
			draw();
			expect(live.size).toBe(0);
			expect([...releaseCounts.values()]).toEqual([1, 1, 1, 1, 1, 1, 1]);
		},
		{
			render(scene) {
				scene.traverseVisible((node) => {
					if (!(node instanceof Mesh) || !(node.geometry instanceof InstancedBufferGeometry))
						return;
					const { geometry } = node;
					expect(geometry.instanceCount).toBe(1);
					if (rendered.has(geometry)) return;
					rendered.add(geometry);
					const buffers = () => [...Object.values(geometry.attributes), geometry.index];
					for (const buffer of buffers()) {
						if (!(buffer instanceof BufferAttribute) || live.has(buffer)) continue;
						live.add(buffer);
						buffer.addEventListener('dispose', () => {
							live.delete(buffer);
							releaseCounts.set(buffer, (releaseCounts.get(buffer) ?? 0) + 1);
						});
					}
					// WebGPU also destroys attributes still owned by a submitted geometry.
					geometry.addEventListener('dispose', () => {
						for (const buffer of buffers()) {
							if (buffer instanceof BufferAttribute && live.has(buffer)) buffer.dispose();
						}
					});
				});
			}
		}
	);
});
