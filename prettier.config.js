import codeFormat from './src/config/code-editor/format.json' with { type: 'json' };

/** @type {import("prettier").Config} */
const config = {
	useTabs: true,
	singleQuote: true,
	trailingComma: 'none',
	printWidth: 100,
	plugins: ['prettier-plugin-svelte'],
	overrides: [
		{ files: '*.svelte', options: { parser: 'svelte' } },
		{
			files: 'src/routes/**/presets/[0-9]*-*.ts',
			options: { printWidth: codeFormat.codeColumns, tabWidth: codeFormat.codeTabSize }
		}
	]
};

export default config;
