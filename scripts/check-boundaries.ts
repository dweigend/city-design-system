import { resolve } from 'node:path';
import type { ICruiseResult } from 'dependency-cruiser';

const root = resolve(import.meta.dir, '..');
/** Read the real dependency graph and its named violations for a source tree. */
export function readImportGraph(cwd: string, roots: string[]): ICruiseResult {
	const result = Bun.spawnSync(
		[
			'node',
			resolve(root, 'node_modules/.bin/depcruise'),
			'--config',
			resolve(root, '.dependency-cruiser.cjs'),
			'--ts-config',
			resolve(root, 'tsconfig.json'),
			'--output-type',
			'json',
			...roots
		],
		{ cwd, stderr: 'inherit' }
	);
	if (result.exitCode !== 0) throw Error(`dependency-cruiser exited with ${result.exitCode}`);
	return JSON.parse(result.stdout.toString()) as ICruiseResult;
}

if (import.meta.main) {
	const graph = readImportGraph(root, ['src', 'scripts']);
	const errors = graph.summary.violations.filter(({ rule }) => rule.severity === 'error');
	for (const { rule, from, to } of errors) console.error(`${rule.name}: ${from} → ${to}`);
	if (errors.length) process.exitCode = 1;
	else console.log('Import boundaries passed.');
}
