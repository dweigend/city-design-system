import { resolveInput } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import { specimenSettings, surfaceSchema } from '$lib/scene/surface-specimens';
import type { InspectorGroup } from '$lib/ui/inspector';
import { readGroups, readParameters } from '../_inspector/groups';
import type { DemoSession } from '../_inspector/session.svelte';
import { readControl, readSpecimen } from './controls';

export const parameters = readParameters(surfaceSchema);

export function readSurfaceQuery(query: Pick<URLSearchParams, 'get' | 'has'>) {
	const show = (query.get('show') ?? '')
		.split(',')
		.flatMap((value) => familyNames.find((family) => family === value) ?? []);
	const levels = (query.get('levels') ?? '')
		.split(',')
		.flatMap((value) => surfaceLevels.find((level) => level === value) ?? []);
	const zoom = (key: string) => {
		const value = Number(query.get(key));
		return query.has(key) && Number.isFinite(value) ? value : 1;
	};
	const specimen = readSpecimen(query);
	return {
		preset: specimen === 'board' ? 'plates' : 'library',
		input: resolveInput(surfaceSchema, {
			specimen,
			body: query.get('body'),
			level: query.get('level'),
			transparency: query.get('display') === 'transparency',
			moduleScale: readControl(query.get('module'), specimenSettings.moduleScaleBand),
			seed: readControl(query.get('seed'), specimenSettings.seedBand),
			compareLevels: levels.length > 0
		}),
		show,
		levels,
		boardFit: { zoom: zoom('zoom') },
		bodyFit: { zoom: zoom('bodyZoom') }
	} as const;
}

export function surfaceGroups(
	session: DemoSession,
	setSpecimen: (value: string) => void
): readonly InspectorGroup[] {
	const { input, inputs, preset } = session.snapshot;
	const board = preset.id === 'surfaces/plates';
	const groups = readGroups(inputs, input, (id, value) => {
		const current = session.snapshot.input;
		session.setInput({
			...current,
			[id]: value,
			...(id === 'level' && board && Object.hasOwn(inputs, 'compareLevels')
				? { compareLevels: false }
				: {})
		});
	});
	const controls = groups.find(({ id }) => id === 'Parameters')?.controls ?? [];
	return [
		{
			id: 'surface',
			label: 'Material',
			controls: [
				{
					...surfaceSchema.specimen,
					id: 'specimen',
					value: board ? 'board' : 'body',
					onChange: (value: string | number | boolean) => setSpecimen(String(value))
				},
				...controls.map((field) =>
					field.kind === 'choice' && field.id === 'body' && input.body !== 'ground'
						? { ...field, options: field.options.filter(({ value }) => value !== 'ground') }
						: field
				)
			]
		},
		...groups.filter(({ id }) => id !== 'Parameters')
	];
}
