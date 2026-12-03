/** Public library entries available to editable presets. */
export const presetModule = /^(core|domain|world|scene)\/[a-z][a-z0-9-]*$/;

/** These scene modules depend on the stage or its UI. */
export const blockedModules = Object.freeze([
	'scene/stage',
	'scene/stage-view',
	'scene/stage-stills',
	'scene/sandbox-interaction',
	'scene/sketch',
	'scene/house-projection',
	'scene/city-volume-projection'
]);

/** @param {string} specifier */
export function readPresetModule(specifier) {
	if (!specifier.startsWith('$lib/')) return;
	const name = specifier.slice('$lib/'.length);
	if (presetModule.test(name) && !blockedModules.includes(name)) return name;
}
