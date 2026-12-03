import { expect, test } from 'bun:test';
import { defaults } from '../../config/blocks-board';
import type { Vec3 } from '../../lib/core/geometry';
import { buildDistrict, presentDistrict, readPickTargets, readSlotElement } from './district';
import { districtGrid, houses, readGroundSlot } from './grid';
import {
	matchPreset,
	presets,
	readPreset,
	readSlotMaterial,
	setSlotMaterial,
	slotIds
} from './materials';
import { pickNearest } from './pick';

const options = { level: 'near', moduleScale: 1 } as const;
const memphis = readPreset('memphis');

test('builds the same cut-out from the same materials and emits every role slot', () => {
	const parts = buildDistrict(memphis, options);
	expect(buildDistrict(memphis, options)).toEqual(parts);
	const slots = new Set(parts.map(({ slot }) => slot).filter(Boolean));
	expect([...slots].sort()).toEqual([...slotIds].sort());
	expect(new Set(parts.map(({ drawable }) => drawable.id)).size).toBe(parts.length);
	for (const { drawable } of parts)
		expect(JSON.stringify(drawable.shape)).not.toMatch(/#[a-f\d]{3,8}\b|"colou?r"/i);
});

test('stands every house on whole grid cells inside the block, with the ring as street', () => {
	const [columns, rows] = districtGrid;
	for (const { cells } of houses) {
		const [x, y, w, h] = cells;
		expect(x).toBeGreaterThan(0);
		expect(y).toBeGreaterThan(0);
		expect(x + w).toBeLessThan(columns);
		expect(y + h).toBeLessThan(rows);
		expect(readGroundSlot(x, y)).toBeUndefined();
	}
	for (let cx = 0; cx < columns; cx++) {
		expect(readGroundSlot(cx, 0)).toBe('street');
		expect(readGroundSlot(cx, rows - 1)).toBe('street');
	}
});

test('changing one slot repaints only that slot', () => {
	const before = buildDistrict(memphis, options);
	const after = buildDistrict(setSlotMaterial(memphis, 'roof', readSlotMaterial('cork')), options);
	const colors = (parts: typeof before, roof: boolean) =>
		parts.filter(({ slot }) => (slot === 'roof') === roof).map(({ drawable }) => drawable.color);
	expect(colors(after, false)).toEqual(colors(before, false));
	expect(new Set(colors(after, true))).toEqual(new Set(['--model-cork']));
	expect(colors(before, true)).not.toContain('--model-cork');
});

test('presets cover every slot with a palette family and are recognised again', () => {
	for (const { id, materials } of presets) {
		expect(Object.keys(materials).sort()).toEqual([...slotIds].sort());
		expect(matchPreset(materials)).toBe(id);
	}
	expect(matchPreset(setSlotMaterial(memphis, 'facade', readSlotMaterial('cork')))).toBeUndefined();
	expect(readSlotMaterial('cork', 'pink')).toEqual({ family: 'cork' });
	expect(readSlotMaterial('board')).toEqual({ family: 'board', tone: 'white' });
	expect(readSlotMaterial('perforated')).toEqual({ family: 'perforated', tone: 'orange' });
	expect(() => readPreset('missing')).toThrow(RangeError);
});

test('dims everything outside the selected slot and isolates one element', () => {
	const parts = buildDistrict(memphis, options);
	const shown = presentDistrict(parts, 'roof');
	expect(shown).toHaveLength(parts.length);
	parts.forEach(({ slot }, index) =>
		expect(shown[index].colorMix === undefined).toBe(slot === 'roof')
	);
	const tower = presentDistrict(parts, 'accent', 'tower');
	expect(tower.length).toBeGreaterThan(0);
	expect(tower.every(({ id }) => id.startsWith('tower/'))).toBe(true);
	expect(readSlotElement(parts, 'accent')).toBe('tower');
	expect(readSlotElement(parts, 'water')).toBe('water');
});

test('a ray from above picks the roof of the tower, and a ray past the block picks nothing', () => {
	const parts = buildDistrict(memphis, options).filter(({ slot }) => slot);
	const targets = parts.map((part) => ({ value: part, shape: part.drawable.shape }));
	const cell = defaults.districtCellM;
	const down: Vec3 = [0, 0, -1];
	const hit = pickNearest({ origin: [7 * cell, 6 * cell, 100], direction: down }, targets);
	expect(hit?.slot).toBe('roof');
	expect(hit?.element).toBe('tower');
	const street = pickNearest({ origin: [cell / 2, cell / 2, 100], direction: down }, targets);
	expect(street?.slot).toBe('street');
	expect(pickNearest({ origin: [-50, -50, 100], direction: down }, targets)).toBeUndefined();
	const side = pickNearest(
		{ origin: [7 * cell, -40, 6 * defaults.districtStoreyM + 1.6], direction: [0, 1, 0] },
		targets
	);
	expect(side?.element).toBe('tower');
	expect(side?.slot === 'accent' || side?.slot === 'plinth').toBe(true);
});

test('a tree crown in front of the lawn hides it from a pick', () => {
	const parts = buildDistrict(memphis, options);
	const canopy = parts.find(({ drawable }) => drawable.id === 'grove/canopy');
	if (canopy?.drawable.shape.kind !== 'mesh') throw new Error('Expected a canopy mesh');
	const { positions, indices } = canopy.drawable.shape;
	const corner = (k: number, axis: number) => positions[indices[k] * 3 + axis];
	const center = [0, 1].map((axis) => (corner(0, axis) + corner(1, axis) + corner(2, axis)) / 3);
	const ray = { origin: [center[0], center[1], 100] as Vec3, direction: [0, 0, -1] as Vec3 };
	const hit = pickNearest(ray, readPickTargets(parts));
	expect(hit?.drawable.id).toStartWith('grove/');
	expect(hit?.slot).toBeUndefined();
	const lawn = pickNearest(ray, readPickTargets(parts.filter(({ slot }) => slot)));
	expect(lawn?.slot).toBe('lawn');
});

test('the single view keeps the chosen house when it carries the chosen slot', () => {
	const parts = buildDistrict(memphis, options);
	expect(readSlotElement(parts, 'roof', 'tower')).toBe('tower');
	expect(readSlotElement(parts, 'plinth', 'studio')).toBe('studio');
	expect(readSlotElement(parts, 'accent', 'hall')).toBe('tower');
	expect(readSlotElement(parts, 'roof')).toBe(readSlotElement(parts, 'roof', 'water'));
});
