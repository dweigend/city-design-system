import { expect, test } from 'bun:test';
import { readScore } from '../../lib/domain/motion-score';
import { planMotion } from '../../lib/scene/motion-projection';
import { readBaseCity } from '../_base-city/base-city';
import { buildSupplyLoop } from './day-loop';

const base = readBaseCity();
const loop = buildSupplyLoop(base);
const { score } = loop;
const at = (share: number) => readScore(score, share * score.durationS);

test('reaches every house of the base city with water and with power', () => {
	const everyHouse = base.houses.map(({ index }) => index);
	expect(loop.systems.map(({ kind }) => kind)).toEqual(['water', 'power']);
	for (const { served } of loop.systems) expect(served).toEqual(everyHouse);
});

test('reads the same city for the same moment and closes the day without a seam', () => {
	expect(at(0.3)).toEqual(at(0.3));
	const start = at(0);
	const end = readScore(score, score.durationS);
	expect(end.values).toEqual(start.values);
	expect(end.flows).toEqual(start.flows);
});

test('holds rain on the roofs before the basin fills and stores it in the cistern', () => {
	expect(at(0.02).values.rain).toBe(0);
	expect(at(0.2).values.rain).toBe(1);
	expect(at(0.3).values['soak/0']).toBeGreaterThan(at(0.3).values.basin);
	expect(at(0.62).values.basin).toBe(1);
	expect(at(0.5).values.rain).toBe(0);
	expect(at(0.5).values.runoff).toBe(1);
	expect(at(0.96).values.cistern).toBeGreaterThan(at(0.66).values.cistern);
	expect(at(0.96).values.basin).toBeLessThan(at(0.66).values.basin);
});

test('charges the battery in the sun and empties it over the night', () => {
	expect(at(0.56).values.sun).toBe(1);
	expect(at(0.74).values.charge).toBeGreaterThan(at(0.4).values.charge);
	expect(at(0.2).values.charge).toBeLessThan(at(0.9).values.charge);
	expect(at(0.9).values.night).toBe(1);
	expect(at(0.56).values.night).toBe(0);
});

test('never lets neighboring planted roofs soak in step', () => {
	const { values } = at(0.2);
	expect(new Set([values['soak/0'], values['soak/1'], values['soak/2']]).size).toBe(3);
});

test('turns the direction of each system with its day', () => {
	const lit = (share: number, suffix: string) =>
		Object.entries(at(share).flows)
			.filter(([id]) => id.endsWith(suffix))
			.reduce((sum, [, { intensities }]) => sum + intensities.reduce((a, b) => a + b, 0), 0);
	expect(lit(0.3, '/in')).toBeGreaterThan(0);
	expect(lit(0.9, '/out')).toBeGreaterThan(0);
	const waterOut = Object.entries(at(0.3).flows).filter(
		([id]) => id.startsWith('water/') && id.endsWith('/out')
	);
	expect(waterOut.every(([, { intensities }]) => intensities.every((value) => value === 0))).toBe(
		true
	);
});

test('binds every track to parts it built once and moves only their look', () => {
	const plan = planMotion(score, loop.drawables, loop.bindings);
	expect(plan.boundCount).toBeGreaterThan(0);
	const shown = plan.project(at(0.3));
	expect(shown.map(({ shape }) => shape)).toEqual(loop.drawables.map(({ shape }) => shape));
	expect(shown).not.toBe(loop.drawables);
	expect(plan.project(at(0.3))).toBe(shown);
});

test('stays within a phone budget of moving parts', () => {
	expect(loop.drawables.length).toBeLessThan(2000);
});

test('keeps both stores in the frame whichever system is shown', () => {
	expect(loop.landmarks.length).toBe(4);
	const wide = base.readFit('plan', loop.landmarks).subject;
	const city = base.readFit('plan').subject;
	expect((wide?.halfWidth ?? 0) * (wide?.halfHeight ?? 0)).toBeGreaterThan(
		(city?.halfWidth ?? 0) * (city?.halfHeight ?? 0)
	);
});

test('changes system visibility without changing the order or geometry of the moving parts', () => {
	const plan = planMotion(score, loop.drawables, loop.bindings);
	const parts = plan.project(at(0.3));
	const visibleIds = (kind: 'water' | 'power') => {
		const shown = loop.presentParts(parts, kind);
		expect(shown.map(({ shape }) => shape)).toEqual(parts.map(({ shape }) => shape));
		return shown.filter(({ visible }) => visible !== false).map(({ id }) => id);
	};
	const water = visibleIds('water');
	expect(water).toContain('basin/plate');
	expect(water).not.toContain('battery/plate');
	const power = visibleIds('power');
	expect(power).toContain('battery/plate');
	expect(power).not.toContain('basin/plate');
	expect(loop.presentParts(parts, 'all')).toBe(parts);
});
