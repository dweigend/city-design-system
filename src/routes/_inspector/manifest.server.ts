import type { InputSchema } from '$lib/core/params';
import { readPresetId } from './preset-path';

type Metadata = { id: string; label: string; inputs: InputSchema };

const modules = import.meta.glob<{ label: string; inputs: InputSchema }>(
	'../landscape/presets/*.ts',
	{ eager: true }
);
const manifest = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.map(([path, { label, inputs }]) => ({ id: readPresetId(path), label, inputs }));

export function readPresetManifest(chapter: string): Metadata[] {
	const prefix = chapter + '/';
	return manifest
		.filter(({ id }) => id.startsWith(prefix))
		.map((preset) => ({ ...preset, id: preset.id.slice(prefix.length) }));
}
