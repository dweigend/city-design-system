import type { InputSchema } from '$lib/core/params';
import { readPresetEntries } from './preset-path';

type Metadata = { id: string; label: string; inputs: InputSchema };

const modules = import.meta.glob<{ label: string; inputs: InputSchema }>(
	['../*/presets/[0-9]*-*.ts', '!../*/presets/*.test.ts'],
	{ eager: true }
);
const manifest = readPresetEntries(modules).map(([id, { label, inputs }]) => ({
	id,
	label,
	inputs
}));

export function readPresetManifest(chapter: string): Metadata[] {
	const prefix = chapter + '/';
	return manifest
		.filter(({ id }) => id.startsWith(prefix))
		.map((preset) => ({ ...preset, id: preset.id.slice(prefix.length) }));
}
