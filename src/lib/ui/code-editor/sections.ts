export function readSections(source: string) {
	return Array.from(
		source.matchAll(/^\/\/ [1-4] (Imports|Variables|Inputs|Visualization)$/gm),
		(match) => ({ name: match[1], from: match.index })
	);
}
