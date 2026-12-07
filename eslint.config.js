import { noRestrictedConstructors } from './scripts/config/no-restricted-constructors.js';
import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

/** @param {string} selector @param {string} message */
const forbid = (selector, message) => ({ selector, message });
const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');
const code = '{js,mjs,cjs,ts,mts,cts,jsx,tsx}';
const headlessLayers = 'src/lib/{core,domain,world}';
const headless = [`${headlessLayers}/**/*.${code}`, `${headlessLayers}/**/*.svelte`];
const headlessGlobals = ['window', 'document', 'navigator', 'requestAnimationFrame'];
const browserOnlyGlobals = Object.keys(globals.browser).filter((name) => !(name in globals.node));
const library = 'src/lib/{core,domain,world,scene,facade,ui}';
const invalidLibraryPath = forbid(
	'Program',
	'Keep library files in a flat module directly under a layer.'
);
const kitPath = 'src/lib/ui/**';
const stagePath = 'src/lib/scene/stage/**';

const namedExports = forbid('ExportAllDeclaration', 'Export each public name explicitly.');
const color = '/#(?:[\\da-f]{8}|[\\da-f]{6}|[\\da-f]{4}|[\\da-f]{3})\\b|(?:rgb|hsl)a?\\(|^--/i';
const colorValues = 'Use a slot name in headless geometry.';
const styles = [
	forbid('SvelteStyleElement', 'Put styles in src/app.css.'),
	forbid(
		'SvelteAttribute[key.name=/^style$/i], SvelteShorthandAttribute[key.name="style"]',
		'Use a class instead of a style attribute.'
	),
	forbid('SvelteStyleDirective', 'Use a class instead of a style directive.')
];
const kitPackage = '/^(bits-ui|lucide-svelte)(?:\\/|$)/';
const kit = forbid(
	[
		`:matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression, TSImportType, TSExternalModuleReference) Literal[value=${kitPackage}]`,
		`CallExpression[callee.name="require"] > Literal[value=${kitPackage}]`
	].join(', '),
	'Import Bits UI and Lucide only in src/lib/ui.'
);
const controls = forbid(
	'SvelteElement[kind="html"][name.name=/^(button|input|select|textarea)$/i]',
	'Use a control from src/lib/ui.'
);

/** @param {string} expression @param {string} names */
function namedCallee(expression, names) {
	const pattern = `/^(${names})$/`;
	return `${expression} > :matches(Identifier[name=${pattern}], MemberExpression[property.name=${pattern}], MemberExpression[property.value=${pattern}]).callee`;
}

const palette = forbid(
	`Literal[value=${color}], TemplateElement[value.cooked=${color}]`,
	colorValues
);
const paletteConstructors = {
	names: ['Color'],
	message: colorValues
};
const stageConstructors = {
	names: ['WebGPURenderer', 'WebGLRenderer', 'PerspectiveCamera', 'OrthographicCamera'],
	message: 'Create renderers and cameras in src/lib/scene/stage.'
};
const stage = [
	forbid(
		namedCallee('CallExpression', 'setAnimationLoop|requestAnimationFrame'),
		'Start frame loops in src/lib/scene/stage.'
	)
];

// Flat config replaces selector lists. Compose the restrictions for each source path.
const scopes = [
	{
		files: [`**/*.${code}`],
		ignores: [kitPath, stagePath, ...headless],
		rules: [namedExports, kit, ...stage],
		constructors: [stageConstructors]
	},
	{
		files: [`${headlessLayers}/**/*.${code}`],
		rules: [namedExports, kit, ...stage, palette],
		constructors: [stageConstructors, paletteConstructors]
	},
	{
		files: [`${kitPath}/*.${code}`],
		rules: [namedExports, ...stage],
		constructors: [stageConstructors]
	},
	{ files: [`${stagePath}/*.${code}`], rules: [namedExports, kit], constructors: [] },
	{
		files: ['**/*.svelte'],
		ignores: [kitPath, stagePath, ...headless],
		rules: [namedExports, kit, ...stage, ...styles, controls],
		constructors: [stageConstructors]
	},
	{
		files: [`${headlessLayers}/**/*.svelte`],
		rules: [namedExports, kit, ...stage, palette, ...styles, controls],
		constructors: [stageConstructors, paletteConstructors]
	},
	{
		files: ['src/lib/ui/**/*.svelte'],
		rules: [namedExports, ...stage, ...styles],
		constructors: [stageConstructors]
	},
	{
		files: ['src/lib/scene/stage/**/*.svelte'],
		rules: [namedExports, kit, ...styles, controls],
		constructors: []
	}
];
const typedRules = Object.fromEntries(
	ts.configs.recommendedTypeCheckedOnly
		.flatMap((config) => Object.entries(config.rules ?? {}))
		.filter(([name]) => name.startsWith('@typescript-eslint/'))
);
/** @param {ReturnType<typeof forbid>[]} selectors @returns {['error', ...ReturnType<typeof forbid>[]]} */
const restrict = (selectors) => ['error', ...selectors];

const architecturePlugin = {
	rules: { 'no-restricted-constructor': noRestrictedConstructors }
};
const restrictedSyntax = scopes.flatMap(({ rules, constructors, files, ignores = [] }) => {
	/** @type {Record<string, ['error', typeof constructors]>} */
	const constructorRule = constructors.length
		? { 'architecture/no-restricted-constructor': ['error', constructors] }
		: {};
	return [
		{
			files,
			ignores,
			plugins: { architecture: architecturePlugin },
			rules: { 'no-restricted-syntax': restrict(rules), ...constructorRule }
		},
		{
			files: files.map((file) => [file, 'src/lib/**']),
			ignores: [...ignores, `${library}/*/*`],
			plugins: { architecture: architecturePlugin },
			rules: {
				'no-restricted-syntax': restrict([...rules, invalidLibraryPath]),
				...constructorRule
			}
		}
	];
});

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		linterOptions: { noInlineConfig: true },
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			'no-undef': 'off',
			'@typescript-eslint/no-non-null-assertion': 'error',
			complexity: ['warn', 10],
			'max-lines': ['warn', { max: 200, skipBlankLines: true, skipComments: true }]
		}
	},
	{
		files: ['.dependency-cruiser.cjs'],
		rules: {
			'@typescript-eslint/no-require-imports': [
				'error',
				{ allow: ['^\\./src/routes/_inspector/preset-modules\\.js$'] }
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: { parserOptions: { parser: ts.parser } }
	},
	{
		files: headless,
		rules: {
			'no-restricted-globals': [
				'error',
				{
					globals: headlessGlobals,
					checkGlobalObject: true
				}
			]
		}
	},
	{
		files: [`src/config/**/*.${code}`, 'src/config/**/*.svelte'],
		rules: {
			'no-restricted-globals': [
				'error',
				{
					globals: [
						...new Set([
							...browserOnlyGlobals,
							'navigator',
							'localStorage',
							'sessionStorage',
							'process',
							'Bun',
							'fetch'
						])
					],
					checkGlobalObject: true
				}
			]
		}
	},
	{
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		ignores: ['src/**/*.test.ts'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				tsconfigRootDir: import.meta.dirname
			}
		},
		rules: {
			...typedRules,
			'@typescript-eslint/switch-exhaustiveness-check': [
				'error',
				{ considerDefaultExhaustiveForUnions: true }
			]
		}
	},
	{
		files: ['src/**/*.svelte'],
		// Svelte-check validates template calls, including inferred snippet props.
		rules: { '@typescript-eslint/no-unsafe-call': 'off' }
	},
	...restrictedSyntax
);
