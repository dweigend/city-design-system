import { decodedMappings, TraceMap } from '@jridgewell/trace-mapping';
import { parse, type ImportDeclaration, type Node } from 'acorn';
import { transform } from 'sucrase';
import { defaults } from '../../config/inspector';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { Input } from './types';
type Modules = Readonly<Record<string, Readonly<Record<string, unknown>>>>;
type Locate = (from: number, to: number) => Pick<Diagnostic, 'from' | 'to'>;
export class CodeError extends Error {
	constructor(readonly diagnostic: Diagnostic) {
		super(diagnostic.message);
	}
}

const newLine = /\r\n|[\r\n\u2028\u2029]/g;
const lineStarts = (text: string) => [
	0,
	...Array.from(text.matchAll(newLine), (line) => line.index + line[0].length)
];
function sourceLocator(source: string, generated: string, map: TraceMap): Locate {
	const original = lineStarts(source);
	const starts = lineStarts(generated);
	const mappings = decodedMappings(map);
	function offset(index: number) {
		if (index >= generated.length) return source.length;
		const line = starts.findLastIndex((start) => start <= index);
		const column = index - starts[line];
		const segment = mappings[line]?.findLast(([start]) => start <= column);
		const mapped =
			segment && segment.length !== 1
				? original[segment[2]] + segment[3] + column - segment[0]
				: (original[line] ?? source.length) + column;
		return Math.min(source.length, mapped);
	}
	return (start, end) => {
		const from = offset(start);
		return { from, to: Math.min(source.length, Math.max(from + 1, offset(end - 1) + 1)) };
	};
}
function codeError(error: unknown, locate: Locate) {
	const message = error instanceof Error ? error.message : 'Could not parse source';
	const offset: unknown = error instanceof Error ? Reflect.get(error, 'pos') : undefined;
	return new CodeError(
		typeof offset === 'number' ? { message, ...locate(offset, offset + 1) } : { message }
	);
}
function rejectUnavailable(program: Node, fail: (message: string, node: Node) => never) {
	const nodes: unknown[] = [program];
	while (nodes.length) {
		const value = nodes.pop();
		if (Array.isArray(value)) nodes.push(...(value as unknown[]));
		else if (value && typeof value === 'object' && 'type' in value) {
			const node = value as Node;
			if (node.type === 'ImportExpression') fail('Dynamic import() is unavailable', node);
			if (
				node.type === 'MetaProperty' &&
				'meta' in node &&
				(node.meta as { name?: string })?.name === 'import'
			)
				fail('Module metadata is unavailable', node);
			nodes.push(...(Object.values(node) as unknown[]));
		}
	}
}
function unusedName(code: string, name: string) {
	while (code.includes(name)) name += '_';
	return name;
}
function importBindings(
	node: ImportDeclaration,
	modules: Modules,
	library: string,
	fail: (message: string, node: Node) => never
) {
	const key = node.source.value;
	if (typeof key !== 'string' || !Object.hasOwn(modules, key))
		return fail(`Import "${key}" is unavailable`, node.source);
	if (!node.specifiers.length || node.attributes?.length)
		return fail('Use a named library import', node);
	return node.specifiers.map((specifier) => {
		if (specifier.type !== 'ImportSpecifier') return fail('Use a named library import', specifier);
		const name =
			specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value;
		if (typeof name !== 'string' || !Object.hasOwn(modules[key], name))
			return fail(`"${name}" is unavailable from "${key}"`, specifier.imported);
		return `const ${specifier.local.name} = ${library}[${JSON.stringify(key)}][${JSON.stringify(name)}];`;
	});
}
function prepareSource(source: string) {
	const limit = defaults.codeSourceBytes;
	if (source.length > limit || new TextEncoder().encode(source).length > limit)
		throw new CodeError({ message: `Source exceeds ${limit} UTF-8 bytes` });
	let locate: Locate = (from, to) => ({ from, to: Math.min(source.length, to) });
	try {
		const { code, sourceMap } = transform(source, {
			transforms: ['typescript'],
			keepUnusedImports: true,
			filePath: 'preset.ts',
			sourceMapOptions: { compiledFilename: 'preset.js' }
		});
		locate = sourceLocator(source, code, new TraceMap(JSON.stringify(sourceMap)));
		const program = parse(code, {
			ecmaVersion: 'latest',
			sourceType: 'module',
			preserveParens: true
		});
		const fail = (message: string, node: Node): never => {
			throw new CodeError({ message, ...locate(node.start, node.end) });
		};
		rejectUnavailable(program, fail);
		return { code, program, fail };
	} catch (error) {
		throw error instanceof CodeError ? error : codeError(error, locate);
	}
}
function link(
	{ code, program, fail }: ReturnType<typeof prepareSource>,
	modules: Modules,
	named: readonly string[]
) {
	const library = unusedName(code, '__presetModules');
	const output = unusedName(code, '__presetOutput');
	const imports: string[] = [];
	const exported = new Set<string>();
	let cursor = 0;
	let body = '';
	for (const node of program.body) {
		if (!node.type.startsWith('Export') && node.type !== 'ImportDeclaration') continue;
		body += code.slice(cursor, node.start);
		cursor = node.end;
		if (node.type === 'ImportDeclaration') {
			imports.push(...importBindings(node, modules, library, fail));
			body += ';';
			continue;
		}
		if (node.type === 'ExportDefaultDeclaration') {
			exported.add('default');
			const { declaration } = node;
			const namedDeclaration =
				declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration';
			const name = namedDeclaration ? declaration.id?.name : undefined;
			const value = code.slice(declaration.start, node.end);
			body += name ? `${value};${output} = ${name};` : `${output} = ${value};`;
			continue;
		}
		if (node.type !== 'ExportNamedDeclaration' || !named.length)
			fail('Export only the default preset output', node);
		else {
			const declaration = node.declaration;
			if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const')
				return fail('Export label and inputs as constants', node);
			for (const { id } of declaration.declarations) {
				if (id.type !== 'Identifier' || !named.includes(id.name))
					return fail('Export only label, inputs and the default draw function', id);
				exported.add(id.name);
			}
			body += code.slice(declaration.start, node.end);
		}
	}
	body += code.slice(cursor);
	if (!exported.has('default')) throw new CodeError({ message: 'Export a default preset output' });
	for (const name of named)
		if (!exported.has(name)) throw new CodeError({ message: `Export ${name}` });

	// An async function preserves strict module top-level await in the authoring worker.
	const { constructor: AsyncFunction } = Object.getPrototypeOf(async () => {}) as {
		constructor: FunctionConstructor;
	};
	const result = named.length ? `{ ${named.join(', ')}, default: ${output} }` : output;
	const codeBody = `"use strict";let ${output};\n${imports.join('\n')}\n${body}\nreturn ${result};`;
	const load = new AsyncFunction(library, codeBody) as (imports: Modules) => Promise<unknown>;
	return () => load(modules);
}

export async function loadEditedModule(
	source: string,
	loadModule: (key: string) => Promise<Modules[string] | undefined>
) {
	const prepared = prepareSource(source);
	const keys = new Set<string>();
	for (const node of prepared.program.body)
		if (node.type === 'ImportDeclaration' && typeof node.source.value === 'string')
			keys.add(node.source.value);
	const modules = Object.create(null) as Record<string, Modules[string]>;
	async function load(key: string) {
		const module = await loadModule(key);
		if (module) modules[key] = module;
	}
	await Promise.all([...keys].map(load));
	return link(prepared, modules, ['label', 'inputs'])();
}

/** Compiles one strict module with named library imports and a single default output. */
export function compileModule(source: string, modules: Modules) {
	const load = link(prepareSource(source), modules, []);
	return async (input: Input): Promise<unknown> => {
		const value = await load();
		return typeof value === 'function' ? (value as (input: Input) => unknown)(input) : value;
	};
}
