import { expect, test } from 'bun:test';
import { readPilotNumberCount } from './pilot-numbers';

test('PILOT L8 excludes authored config and loop controls while counting recipe dimensions', () => {
	const source = `
		const houseConfig = { wall: 0.35, depth: 8 };
		const premises = [0, 1, -1, 2, -2];
		for (let i = 3; i < 7; i += 4) {
			build(i, 2.5);
		}
		while (left < 12) place(17);
		do stack(9); while (remaining > 6);
	`;
	expect(readPilotNumberCount(source)).toBe(4);
});

test('catalogue recipes use registered dimensions and the source audit catches an inline dimension', async () => {
	const directory = `${import.meta.dir}/../src/lib/world/architecture-studies`;
	const sources = Array.from(new Bun.Glob('tectonic-*.ts').scanSync(directory)).filter(
		(path) => !path.endsWith('.test.ts')
	);
	const counts = await Promise.all(
		sources.map(async (path) => ({
			path,
			freeNumbers: readPilotNumberCount(await Bun.file(`${directory}/${path}`).text())
		}))
	);
	expect(sources).toContain('tectonic-houses.ts');
	expect(counts.filter(({ freeNumbers }) => freeNumbers !== 0)).toEqual([]);
	const recipe = await Bun.file(`${directory}/tectonic-houses.ts`).text();
	expect(
		readPilotNumberCount(recipe.replace('width: bay * ratio', 'width: bay * ratio * 1.1'))
	).toBe(1);
});
