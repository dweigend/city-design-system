import { decodedMappings, TraceMap } from '@jridgewell/trace-mapping';
import { parse, type ExportDefaultDeclaration, type ImportDeclaration, type Node } from 'acorn';
import { transform } from 'sucrase';
import { defaults } from '../../config/inspector';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { InputSchema } from '$lib/core/params';
import type { Input } from './types';

type Modules = Readonly<Record<string, Readonly<Record<string, unknown>>>>;
type Edit = Readonly<{ start: number; end: number; text: string }>;
type Locate = (from: number, to: number) => Pick<Diagnostic, 'from' | 'to'>;

export class CodeError extends Error {
	constructor(readonly diagnostic: Diagnostic) {
		super(diagnostic.message);
	}
}

function diagnosticError(error: unknown, locate: Locate) {
	const message = error instanceof Error ? error.message : 'Could not parse source';
	const offset: unknown = error instanceof Error ? Reflect.get(error, 'pos') : undefined;
	return new CodeError({
		message,
		...(typeof offset === 'number' ? locate(offset, offset + 1) : {})
	});
}

function lineStarts(text: string) {
	const starts = [0];
	for (const match of text.matchAll(/\r\n|[\r\n\u2028\u2029]/g))
		starts.push(match.index + match[0].length);
	return starts;
}

function sourceLocator(source: string, generated: string, map: TraceMap): Locate {
	const originalStarts = lineStarts(source);
	const generatedStarts = lineStarts(generated);

	function offset(index: number) {
		if (index >= generated.length) return source.length;
		const nextLine = generatedStarts.findIndex((start) => start > index);
		const line = nextLine < 0 ? generatedStarts.length : nextLine;
		const column = index - generatedStarts[line - 1];
		const segment = decodedMappings(map)[line - 1]?.findLast(([start]) => start <= column);
		if (!segment || segment.length === 1)
			return Math.min(source.length, (originalStarts[line - 1] ?? source.length) + column);
		const [generatedColumn, , originalLine, originalColumn] = segment;
		return Math.min(
			source.length,
			originalStarts[originalLine] + originalColumn + column - generatedColumn
		);
	}

	return (start, end) => {
		const from = offset(start);
		const to = Math.max(from + 1, offset(end - 1) + 1);
		return { from, to: Math.min(source.length, to) };
	};
}

function strip(source: string) {
	try {
		return transform(source, {
			transforms: ['typescript'],
			keepUnusedImports: true,
			filePath: 'preset.ts',
			sourceMapOptions: { compiledFilename: 'preset.js' }
		});
	} catch (error) {
		throw diagnosticError(error, (from, to) => ({ from, to: Math.min(source.length, to) }));
	}
}

function readProgram(source: string, locate: Locate) {
	try {
		return parse(source, { ecmaVersion: 'latest', sourceType: 'module', preserveParens: true });
	} catch (error) {
		throw diagnosticError(error, locate);
	}
}

function isNode(value: unknown): value is Node {
	return !!value && typeof value === 'object' && 'type' in value;
}

function isNamed(node: unknown, name: string) {
	return isNode(node) && 'name' in node && node.name === name;
}

function rejectDynamicImport(program: Node, fail: (message: string, node: Node) => never) {
	const nodes = [program];
	while (nodes.length) {
		const node = nodes.pop();
		if (!node) break;
		if (node.type === 'ImportExpression') fail('Dynamic import() is unavailable', node);
		if (node.type === 'MetaProperty' && 'meta' in node && isNamed(node.meta, 'import'))
			fail('Module metadata is unavailable', node);
		for (const child of Object.values(node)) {
			if (isNode(child)) nodes.push(child);
			else if (Array.isArray(child)) nodes.push(...child.filter(isNode));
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

function defaultExportEdits(node: ExportDefaultDeclaration, output: string): Edit[] {
	const declaration = node.declaration;
	const name =
		declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration'
			? declaration.id?.name
			: undefined;
	return [
		{ start: node.start, end: declaration.start, text: name ? '' : `${output} = ` },
		{ start: node.end, end: node.end, text: name ? `;${output} = ${name};` : ';' }
	];
}

function prepareSource(source: string) {
	if (
		source.length > defaults.codeSourceBytes ||
		new TextEncoder().encode(source).length > defaults.codeSourceBytes
	) {
		throw new CodeError({ message: `Source exceeds ${defaults.codeSourceBytes} UTF-8 bytes` });
	}
	const { code, sourceMap } = strip(source);
	const locate = sourceLocator(source, code, new TraceMap(JSON.stringify(sourceMap)));
	const program = readProgram(code, locate);
	const fail = (message: string, node: Node): never => {
		throw new CodeError({ message, ...locate(node.start, node.end) });
	};
	rejectDynamicImport(program, fail);
	return { code, program, fail };
}

function link(
	{ code, program, fail }: ReturnType<typeof prepareSource>,
	modules: Modules,
	named: readonly string[]
) {
	const library = unusedName(code, '__presetModules');
	const output = unusedName(code, '__presetOutput');
	const edits: Edit[] = [];
	const imports: string[] = [];
	const exports = new Set<string>();
	for (const node of program.body) {
		if (node.type === 'ImportDeclaration') {
			imports.push(...importBindings(node, modules, library, fail));
			edits.push({ start: node.start, end: node.end, text: ';' });
		} else if (node.type === 'ExportDefaultDeclaration') {
			exports.add('default');
			edits.push(...defaultExportEdits(node, output));
		} else if (node.type === 'ExportNamedDeclaration' && named.length) {
			const declaration = node.declaration;
			if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const')
				return fail('Export label and inputs as constants', node);
			for (const { id } of declaration.declarations) {
				if (id.type !== 'Identifier' || !named.includes(id.name))
					return fail('Export only label, inputs and the default draw function', id);
				exports.add(id.name);
			}
			edits.push({ start: node.start, end: declaration.start, text: '' });
		} else if (node.type.startsWith('Export')) {
			fail('Export only the default preset output', node);
		}
	}
	if (!exports.has('default')) throw new CodeError({ message: 'Export a default preset output' });
	for (const name of named) {
		if (!exports.has(name)) throw new CodeError({ message: `Export ${name}` });
	}

	let body = code;
	for (const { start, end, text } of edits.reverse())
		body = body.slice(0, start) + text + body.slice(end);

	const prototype = Object.getPrototypeOf(async () => {}) as { constructor: FunctionConstructor };
	const AsyncFunction = prototype.constructor;
	const result = named.length ? `{ ${named.join(', ')}, default: ${output} }` : output;
	// An async function preserves strict module top-level await in the authoring worker.
	const load = new AsyncFunction(
		library,
		`"use strict";let ${output};\n${imports.join('\n')}\n${body}\nreturn ${result};`
	) as (imports: Modules) => Promise<unknown>;
	return () => load(modules);
}

export async function loadEditedModule(
	source: string,
	loadModule: (key: string) => Promise<Modules[string] | undefined>
) {
	const prepared = prepareSource(source);
	const keys = new Set(
		prepared.program.body.flatMap((node) =>
			node.type === 'ImportDeclaration' && typeof node.source.value === 'string'
				? [node.source.value]
				: []
		)
	);
	const modules = Object.create(null) as Record<string, Modules[string]>;
	await Promise.all(
		[...keys].map(async (key) => {
			const module = await loadModule(key);
			if (module) modules[key] = module;
		})
	);
	return link(prepared, modules, ['label', 'inputs'])();
}

/** Compiles one strict module with named library imports and a single default output. */
export function compileModule(source: string, modules: Modules) {
	const load = link(prepareSource(source), modules, []);
	return async (input: Input, schema?: InputSchema): Promise<unknown> => {
		const value = await load();
		if (typeof value !== 'function') return value;
		const run = value as (input: Input, schema?: InputSchema) => unknown;
		return schema === undefined ? run(input) : run(input, schema);
	};
}
