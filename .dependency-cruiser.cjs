const { blockedModules, presetModule } = require('./src/routes/_inspector/preset-modules.js');
const layers = {
	ui: ['ui'],
	facade: ['facade', 'scene', 'world', 'core'],
	scene: ['scene', 'world', 'domain', 'core'],
	world: ['world', 'domain', 'core'],
	domain: ['domain', 'core']
};
const modulePath = 'src/lib/(?:ui|facade|scene|world|domain|core)/[^/]+';
const presetFile = '^src/routes/[^/]+/presets/[0-9]+-[a-z][a-z0-9-]*\\.ts$';
const headlessPackages = '(?:three|svelte|bits-ui|lucide-svelte)';
const installed = '(?:^|/)node_modules/';
const error = (name, from, to) => ({ name, severity: 'error', from, to });
module.exports = {
	forbidden: [
		...Object.entries(layers).map(([layer, allowed]) =>
			error(
				`downward-only-${layer}`,
				{ path: `^src/lib/${layer}/` },
				{
					dependencyTypes: ['local', 'localmodule', 'undetermined'],
					pathNot: `^src/(?:lib/(?:${allowed.join('|')})/|routes/|app\\.css$|config/[^/]+/index\\.ts$)`
				}
			)
		),
		error(
			'downward-only-core',
			{ path: '^src/lib/core/' },
			{ pathNot: '^(?:src/lib/core/|src/config/[^/]+/index\\.ts$|bun:test$)' }
		),
		error(
			'config-imports-only-config',
			{ path: '^src/config/' },
			{ pathNot: '^src/config/(?!.*\\.svelte$)' }
		),
		error('no-file-cycles', {}, { circular: true }),
		{
			...error('no-module-cycles', { path: `^${modulePath}$` }, { circular: true }),
			scope: 'folder'
		},
		// $1 is the importer's module folder, as captured by the from pattern.
		error(
			'module-entry-only',
			{ path: `^(${modulePath})/` },
			{ path: `^${modulePath}/`, pathNot: `^(?:$1/|${modulePath}/index\\.ts$)` }
		),
		error(
			'module-entry-from-outside',
			{ pathNot: `^${modulePath}/` },
			{ path: `^${modulePath}/`, pathNot: `^${modulePath}/index\\.ts$` }
		),
		error(
			'headless-imports',
			{ path: '^src/lib/(core|domain|world|facade)/' },
			{
				path: [
					`${installed}${headlessPackages}(?:/|$)`,
					`^${headlessPackages}(?:/|$)`,
					'^\\$app(?:/|$)',
					'(^|/)@sveltejs/kit/src/runtime/app/',
					'\\.svelte$'
				].join('|')
			}
		),
		error('app-css-only', { path: '^src/' }, { path: '\\.css$', pathNot: '^src/app\\.css$' }),
		error(
			'preset-worker-safe',
			{ path: presetFile },
			{ pathNot: `^src/lib/${presetModule.source.slice(1, -1)}/index\\.ts$`, path: '.+' }
		),
		error(
			'preset-no-renderer',
			{ path: presetFile },
			{ path: `^src/lib/(?:ui|${blockedModules.join('|')})/`, reachable: true }
		),
		error('routes-own-pages', { path: '^src/lib/' }, { path: '^src/routes/' }),
		error(
			'three-only-in-scene',
			{ pathNot: '^src/lib/scene/' },
			{ path: '^(?:three(?:/|$))|(?:^|/)node_modules/three(?:/|$)' }
		)
	],
	options: {
		doNotFollow: { path: '(^|/)node_modules/' },
		tsPreCompilationDeps: true,
		tsConfig: { fileName: 'tsconfig.json' },
		enhancedResolveOptions: { extensions: ['.ts', '.js', '.svelte'] }
	}
};
