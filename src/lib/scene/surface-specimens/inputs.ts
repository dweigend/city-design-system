import { defineChoice, defineInput } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import { specimenSettings } from '../../../config/surface-specimens';

import { familyLabels, levelLabels } from './labels';

const [moduleMin, moduleMax, moduleStep] = specimenSettings.moduleScaleBand;
const [seedMin, seedMax, seedStep] = specimenSettings.seedBand;

export const surfaceSchema = defineInput({
	specimen: {
		...defineChoice({
			label: 'Specimen',
			default: 'body',
			options: [
				{ value: 'body', label: 'Body' },
				{ value: 'board', label: 'Plates' }
			]
		}),
		description: 'Two-volume library or a board of material plates.'
	},
	body: {
		...defineChoice({
			label: 'Walls',
			default: 'board',
			options: familyNames.map((value) => ({ value, label: familyLabels[value] }))
		}),
		description: 'Shared wall material of the library volumes.'
	},
	level: {
		...defineChoice({
			label: 'Level',
			default: 'near',
			options: surfaceLevels.map((value) => ({ value, label: levelLabels[value] }))
		}),
		description: 'Detail level for openings, marks, grain and joints.'
	},
	transparency: {
		kind: 'boolean',
		label: 'Transparency',
		default: false,
		description: 'Display the same cladding with translucent fills.'
	},
	moduleScale: {
		kind: 'number',
		commit: 'release',
		label: 'Pattern scale',
		default: /* Exact arithmetic: unit scale leaves pitch unchanged. */ 1,
		unit: '×',
		min: moduleMin,
		max: moduleMax,
		step: moduleStep,
		description: 'Scales the pattern module. The triangle budget can increase the applied scale.'
	},
	seed: {
		kind: 'number',
		commit: 'release',
		label: 'Seed',
		default: seedMin,
		unit: '',
		min: seedMin,
		max: seedMax,
		step: seedStep,
		description: 'Selects the deterministic pattern variation.'
	},
	compareLevels: {
		kind: 'boolean',
		label: 'Compare levels',
		default: false,
		description: 'Use the level sequence from a capture URL or the Near, Mid and Pencil sequence.'
	}
});
