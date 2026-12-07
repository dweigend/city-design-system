import type { InputSchema } from '$lib/core/params';
import { readPresetEntries } from './preset-path';
import { readInputSchema, text } from './readers';

type Metadata = { id: string; label: string; inputs: InputSchema };
type PresetModules = Record<string, { label: unknown; inputs: unknown }>;

export function readPresetManifest(
	chapter: string,
	modules: PresetModules = import.meta.glob(
		['../*/presets/[0-9]*-*.ts', '!../*/presets/*.test.ts'],
		{ eager: true }
	)
): Metadata[] {
	const prefix = chapter + '/';
	return readPresetEntries(modules)
		.filter(([id]) => id.startsWith(prefix))
		.map(([id, { label, inputs }]) => ({
			id: id.slice(prefix.length),
			label: text(label, 'label'),
			inputs: readInputSchema(inputs)
		}));
}
