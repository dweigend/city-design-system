import { loadEditedModule } from './transpile';

const library = import.meta.glob<Record<string, unknown>>([
	'../../lib/{core,domain,world,scene}/*/index.ts',
	'!../../lib/scene/{stage,stage-view,sandbox-interaction,sketch,house-projection,city-volume-projection}/index.ts'
]);

export function loadPresetSource(source: string) {
	return loadEditedModule(source, async (key) => {
		if (!/^\$lib\/(core|domain|world|scene)\/[a-z][a-z0-9-]*$/.test(key)) return;
		return library[`../../lib/${key.slice('$lib/'.length)}/index.ts`]?.();
	});
}
