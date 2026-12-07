import { expect } from 'bun:test';
import { resolve } from 'node:path';
import { architecturePipelineRegistry } from '../src/lib/world/architecture-graph';

export const readDoc = (file: string) => Bun.file(resolve(import.meta.dir, '../docs', file)).text();

export function expectHandoverOperations(document: string) {
	const operations = document.split('\n## Library operations\n')[1]?.split('\n## ')[0];
	const table =
		operations
			?.split('\n')
			.map((line) => line.trim())
			.filter((line) => line.startsWith('|')) ?? [];
	const tokens = table.slice(2).flatMap((line) => line.split('|')[1].split(','));
	const ids = tokens.map((token) => {
		const cell = token.trim();
		expect(cell).toMatch(/^(?:`[a-z][a-z0-9-]*`|`body-insert` \((?:sink|pierce)\))$/);
		return cell.replaceAll('`', '');
	});
	// Sink and pierce share one registry ID and have separate acceptance links.
	const expected = architecturePipelineRegistry.ids.flatMap((id) =>
		id === 'body-insert' ? ['body-insert (sink)', 'body-insert (pierce)'] : [id]
	);
	expect(ids.toSorted()).toEqual(expected.toSorted());
}

const inlineNames = (text: string) =>
	Array.from(text.matchAll(/`([a-z][a-z0-9-]*)`/g), ([, name]) => name);

export function expectTypologyInventory(document: string, catalogued: string[]) {
	const inventory = document.split('\n## Place a New Capability')[0];
	const table = inventory.split('\n').filter((line) => line.startsWith('|'));
	const layers = inlineNames(table[0] ?? '');
	// The facade column joins the inventory with the first facade module (house engine, HE5).
	expect(layers).toEqual(
		['core', 'domain', 'world', 'scene', 'facade', 'ui'].filter(
			(layer) => layer !== 'facade' || layers.includes(layer)
		)
	);
	const modules = table.slice(2).flatMap((line) => {
		const cells = line.split('|').slice(3, -1);
		expect(cells).toHaveLength(layers.length);
		return cells.flatMap((cell, index) =>
			inlineNames(cell).map((name) => `${layers[index]}/${name}`)
		);
	});
	const kit = inventory.match(/^\*\*Cross-cutting UI kit \((\d+) modules\)\.\*\* (.+)$/m);
	if (!kit) throw new Error('Missing cross-cutting UI kit inventory');
	const kitNames = inlineNames(kit[2]);
	expect(Number(kit[1])).toBe(kitNames.length);
	modules.push(...kitNames.map((name) => `ui/${name}`));

	expect(modules.sort()).toEqual(catalogued.toSorted());

	const counts = layers.map(
		(layer) =>
			`${catalogued.filter((module) => module.startsWith(`${layer}/`)).length} ${layer === 'ui' ? 'UI' : layer}`
	);
	expect(inventory).toContain(
		`The inventory covers ${catalogued.length} modules from \`bun run modules:catalogue\` (${counts.slice(0, -1).join(', ')}, and ${counts.at(-1)}).`
	);
}
