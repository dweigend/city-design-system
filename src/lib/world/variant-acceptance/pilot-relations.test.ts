import { expect, test } from 'bun:test';
import { cleanSpecimen } from './example';
import { readVariantAcceptance, type AcceptanceInput, type PilotRelations } from './index';

function measure(pilotRelations: PilotRelations, patch: Partial<AcceptanceInput> = {}) {
	return readVariantAcceptance({
		generate: () => ({ ...cleanSpecimen(), pilotRelations, ...patch }),
		seeds: [0],
		paramChanges: [{ label: 'PILOT transfer', params: undefined }]
	}).report.variants[0];
}

test('PILOT measures an independently declared glazing center, clear jamb and dimension count', () => {
	const fit = measure(
		{ glazing: [{ id: 'front-window', axis: 0, centerM: 3, jambM: 2 }] },
		{
			repeatingGroups: ['front-window'],
			freeNumbers: 5
		}
	);
	expect(fit.failures.every(({ rule }) => rule !== 'H8')).toBe(true);
	expect(fit.measures?.freeNumbers).toBe(5);
	expect(fit.measures?.pilot.distinctDimensions).toBe(3);
	const missed = measure({ glazing: [{ id: 'front-window', axis: 0, centerM: 3.5, jambM: 2 }] });
	expect(missed.failures.map(({ rule }) => rule)).toEqual(['H8']);
});

test('missing counterparts fail the specific rank, slot, jamb, stair and tray contracts', () => {
	const missing = 'unpublished';
	const face = { body: 'house', face: missing };
	const result = measure(
		{
			ranks: [{ a: ['front-window', missing], b: [missing, missing], pitchM: 3 }],
			slots: [{ sill: 'front-window', crown: missing, slit: missing, axis: 0, jambM: 1 }],
			jambs: [{ door: 'front-window', loggia: missing, axis: 0, offsetM: 0.5 }],
			stairs: [{ link: missing, door: 'front-window', ground: [0, 0, 0], landing: [3, 0, 1] }],
			trays: [{ opening: 'front-window', floor: face, crest: face, datumM: 4, rimM: 0.6 }]
		},
		{ repeatingGroups: [missing] }
	);
	expect(result.failures.map(({ rule }) => rule)).toEqual(['L4', 'H9', 'H10', 'H11', 'H12', 'H14']);
	expect(result.measures?.pilot.hardMisfits).toBe(0);
	expect(result.measures?.pilot.softMisfits).toBe(1);
});
