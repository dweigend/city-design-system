import type { Display } from '$lib/scene/surface';

export const displayOptions = [
	{ value: 'normal', label: 'Model' },
	{ value: 'drawing', label: 'Drawing' },
	{ value: 'transparency', label: 'Transparency' }
] as const satisfies readonly { value: Display; label: string }[];

export const schemeOptions = [
	{ value: 'workshop', label: 'Workshop' },
	{ value: 'facet', label: 'Facet' },
	{ value: 'pastel', label: 'Pastel' },
	{ value: 'gradient', label: 'Gradient' },
	{ value: 'graphite', label: 'Graphite' }
] as const;

/** Named material palettes offered in the open module study. */
export type SchemeId = (typeof schemeOptions)[number]['value'];

export function readStudyDisplay(value: string | null): Display {
	return displayOptions.find((option) => option.value === value)?.value ?? displayOptions[0].value;
}

export function readStudyScheme(value: string | null): SchemeId {
	return schemeOptions.find((option) => option.value === value)?.value ?? schemeOptions[0].value;
}
