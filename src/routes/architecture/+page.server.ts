import { readPresetManifest } from '../_inspector/manifest.server';

export function load() {
	return { presets: readPresetManifest('architecture') };
}
