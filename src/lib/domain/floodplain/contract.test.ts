import { expect, test } from 'bun:test';
import {
	readAlluvialContacts,
	readChannelBed,
	readOxbowBed,
	readPointBar,
	scrollIntervalYears
} from './index';

test('banks meet the water and the outer side is deeper', () => {
	const water = 1;
	expect(readChannelBed(water, 3, -1, 0.3)).toBe(water);
	expect(readChannelBed(water, 3, 1, 0.3)).toBe(water);
	expect(readChannelBed(water, 3, -0.5, 0.3)).toBeLessThan(readChannelBed(water, 3, 0.5, 0.3));
	expect(readPointBar(water, 0, 3)).toBe(water);
});

test('mature scrolls have flat treads, a riser, and a raster fade', () => {
	const age = 4 * scrollIntervalYears;
	expect(readPointBar(0, age + 1, 3)).toBe(readPointBar(0, age + 20, 3));
	expect(readPointBar(0, age, 3)).toBeGreaterThan(readPointBar(0, age - 1, 3));
	expect(readPointBar(0, age, 0)).toBe(readPointBar(0, age - 1, 0));
});

test('the neck fills before the loop center and the dry scar stays below grade', () => {
	expect(readOxbowBed(-2, 2, 0, 0, 3)).toBe(-2);
	expect(readOxbowBed(-2, 2, 200, 0, 3)).toBeGreaterThan(readOxbowBed(-2, 2, 200, 1, 3));
	expect(readOxbowBed(-2, 2, 900, 0, 3)).toBe(readOxbowBed(-2, 2, 900, 1, 3));
	expect(readOxbowBed(-2, 2, 900, 1, 3)).toBeLessThan(2);
});

test('erosion truncates the original contacts and exposes ordered alluvium', () => {
	expect(readAlluvialContacts([-8, -5, -2], -6, 1, 0)).toEqual([-8, -6, -6, 1]);
	const contacts = readAlluvialContacts([-8, -5, -2], -6, 1, 500);
	expect(contacts[3]).toBeLessThan(1);
	expect(contacts[3]).toBeGreaterThan(contacts[2]);
});
