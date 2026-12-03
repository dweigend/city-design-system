export function readPresetId(path: string) {
	const match = /^\.\.?\/(?:([a-z-]+)\/)?presets\/\d+-([a-z-]+)\.ts$/.exec(path);
	if (!match) throw new Error(`Invalid preset path: ${path}`);
	return match[1] ? `${match[1]}/${match[2]}` : match[2];
}
