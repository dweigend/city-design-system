import { expect, test } from 'bun:test';
import { paintBodyContrast } from '../../../lib/scene/architecture-projection';
import { buildStudyHouse, readStudySite } from '../../../lib/world/architecture-studies';
import { projectStudy } from './projection';
import { displayOptions, readStudyDisplay, readStudyScheme, schemeOptions } from './study-display';

test('the study reads named modes and schemes from search params and falls back safely', () => {
	for (const { value: display } of displayOptions)
		for (const { value: scheme } of schemeOptions) {
			const params = new URLSearchParams({ display, scheme });
			expect(readStudyDisplay(params.get('display'))).toBe(display);
			expect(readStudyScheme(params.get('scheme'))).toBe(scheme);
		}
	for (const value of [null, '', 'constructor', 'unknown']) {
		expect(readStudyDisplay(value)).toBe('normal');
		expect(readStudyScheme(value)).toBe('workshop');
	}
});

function readNeighborPairs(
	cells: ReturnType<typeof readStudySite>['space']['cells'],
	occupancy: ReadonlyMap<string, string>
) {
	const pairs = new Set<string>();
	for (const cell of cells) {
		const owner = occupancy.get(cell.id);
		if (!owner) continue;
		for (const face of cell.faces) {
			const neighbor = face.across ? occupancy.get(face.across) : undefined;
			if (!neighbor || neighbor === owner) continue;
			pairs.add(owner < neighbor ? `${owner}|${neighbor}` : `${neighbor}|${owner}`);
		}
	}
	return pairs;
}

test.each(['2', '6', '19'])(
	'seed %s gives every occupied-cell neighbor pair distinct S1 tones and keeps neighbors stable under selection',
	(seed) => {
		const house = buildStudyHouse(seed);
		const site = readStudySite(house.site, house.plan, house.lattice);
		const state = {
			occupancy: house.run.occupancy,
			placed: house.run.connections.map(({ spec }) => spec),
			counter: /* Exact arithmetic: zero starts the connection counter. */ 0
		};
		const view = {
			system: house.run.system,
			suggestions: house.suggestions,
			guide: true,
			generated: true
		} as const;
		const base = paintBodyContrast(projectStudy(site, state, view, house.run));
		const toneOf = (drawables: typeof base, id: string) =>
			drawables.find((drawable) => drawable.id === id)?.color;

		const s1Palette = new Set([
			'--scheme-body-1',
			'--scheme-body-2',
			'--scheme-body-3',
			'--scheme-body-4'
		]);
		const neighborPairs = readNeighborPairs(site.space.cells, house.run.occupancy);
		expect(neighborPairs.size).toBeGreaterThan(0);
		for (const pair of neighborPairs) {
			const [a, b] = pair.split('|');
			const toneA = toneOf(base, `module/${a}`);
			const toneB = toneOf(base, `module/${b}`);
			expect(toneA && s1Palette.has(toneA), `seed ${seed}: ${a} has S1 tone`).toBe(true);
			expect(toneB && s1Palette.has(toneB), `seed ${seed}: ${b} has S1 tone`).toBe(true);
			expect(toneA, `seed ${seed}: ${a} touches ${b}`).not.toBe(toneB);
		}
		for (const drawable of base) expect('contrastBody' in drawable).toBe(false);

		const selected = paintBodyContrast(
			projectStudy(site, state, { ...view, selected: 'm1' }, house.run)
		);
		expect(toneOf(selected, 'module/m1')).toBe('--scheme-selected');
		const unchanged = base.filter(({ id }) => id.startsWith('module/') && id !== 'module/m1');
		for (const drawable of unchanged) expect(toneOf(selected, drawable.id)).toBe(drawable.color);
	}
);
