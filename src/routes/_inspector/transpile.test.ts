import { expect, test } from 'bun:test';
import { codeModules } from './code-modules';
import { createMeshRegistry } from './codec';
import { CodeError, compileModule } from './transpile';

const modules = codeModules(createMeshRegistry());

function readDiagnostic(source: string) {
	try {
		compileModule(source, modules);
	} catch (error) {
		if (error instanceof CodeError) return error.diagnostic;
		throw error;
	}
	throw new Error('Expected a code diagnostic');
}

test('strips types and resolves named aliases from public modules', async () => {
	const run = compileModule(
		`
		const name: string = typeof create;
		import { PlaceableObject as create } from '$lib/core/object';
		export default (input: { height: number }) => ({ ...input, name });
	`,
		modules
	);
	expect(await run({ height: 7 })).toEqual({ height: 7, name: 'object' });
});

test('accepts a parenthesized default and strict module top-level await', async () => {
	const run = compileModule(
		'export default (await Promise.resolve({kind: "request", input: {}}));',
		modules
	);
	expect(await run({})).toEqual({ kind: 'request', input: {} });
});

test('reports the exact forbidden specifier after stripping types', () => {
	const source =
		"const n: number = 1; import { x } from 'https://example.test/x.js'; export default x;";
	const diagnostic = readDiagnostic(source);
	expect(diagnostic.message).toContain('unavailable');
	expect(source.slice(diagnostic.from, diagnostic.to)).toBe("'https://example.test/x.js'");
});

test('rejects unknown export names and nested dynamic imports', () => {
	const unknown = readDiagnostic(
		"import { internal } from '$lib/core/object'; export default internal;"
	);
	expect(unknown.message).toContain('"internal" is unavailable');
	const source = "export default (async () => import('$lib/core/object'));";
	const diagnostic = readDiagnostic(source);
	expect(diagnostic.message).toContain('Dynamic import()');
	expect(source.slice(diagnostic.from, diagnostic.to)).toBe("import('$lib/core/object')");
});

test('maps syntax errors to the original TypeScript document', () => {
	const source = 'const width: number = ;\nexport default width;';
	const diagnostic = readDiagnostic(source);
	expect(diagnostic.from).toBe(source.indexOf(';'));
	expect(diagnostic.to).toBe(source.indexOf(';') + 1);
});

test('rejects top-level return in strict module source', () => {
	expect(readDiagnostic('return {}; export default {};').message).toContain('return');
});
