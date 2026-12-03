export function readPresetEntries<T>(files: Record<string, T>): [string, T][] {
	const paths = Object.keys(files).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
	return paths.flatMap((path) => {
		const match = /^\.\.?\/(?:([a-z][a-z0-9-]*)\/)?presets\/\d+-([a-z][a-z0-9-]*)\.ts$/.exec(path);
		if (!match) return [];
		const [, chapter, id] = match;
		return [[chapter ? `${chapter}/${id}` : id, files[path]]];
	});
}
