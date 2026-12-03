import library from 'virtual:preset-library';
import { readPresetModule } from './preset-modules.js';
import { loadEditedModule } from './transpile';

export function loadPresetSource(source: string) {
	return loadEditedModule(source, async (key) => {
		const name = readPresetModule(key);
		if (name) return library[`/src/lib/${name}/index.ts`]?.();
	});
}
