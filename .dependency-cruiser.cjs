const { blockedModules, presetModule } = require('./src/routes/_inspector/preset-modules.js');
const layers = {
	ui: ['ui'],
	facade: ['facade', 'scene', 'world', 'core'],
	scene: ['scene', 'world', 'domain', 'core'],
	world: ['world', 'domain', 'core'],
	domain: ['domain', 'core']
};
const configOwners = {
	'lib/domain/address-space': 'address-space',
	'lib/domain/branching-growth': 'branching-growth',
	'lib/domain/subsurface': 'subsurface',
	'lib/world/organic-growth': 'organic-growth',
	'lib/domain/module-body': 'module-body',
	'lib/domain/module-connection': 'module-connection',
	'lib/world/architecture-graph': 'architecture-growth|organic-growth',
	'lib/world/architecture-studies': 'architecture-growth|module-study|tectonic-studies',
	'lib/world/architecture-site': 'architecture-site',
	'lib/world/architecture-structure': 'architecture-structure',
	'lib/world/variant-acceptance':
		'architecture-growth|module-connection|tectonic-studies|variant-acceptance',
	'lib/domain/sandbox-document': 'sandbox-document',
	'lib/core/geometry': 'geometry',
	'lib/core/spatial-sampling': 'spatial-sampling',
	...Object.fromEntries(['dataflow', 'constraint-solver'].map((id) => ['lib/core/' + id, id])),
	'lib/core/random': 'random',
	'lib/core/params': 'inputs',
	'lib/core/object': 'object',
	'lib/core/mesh': 'mesh',
	'lib/domain/movement-network': 'movement-network',
	'lib/domain/city-volume': 'city-volume|spatial-lattice|address-space',
	'lib/domain/face-dock': 'face-dock',
	'lib/domain/terrain-grid': 'terrain-grid',
	'lib/domain/cell-space': 'cell-space',
	'lib/domain/house-court': 'house-court',
	'lib/domain/house-dress': 'house-dress',
	'lib/domain/massing': 'massing',
	'lib/domain/river-metrics': 'river-metrics',
	'lib/domain/structure': 'structure',
	'lib/domain/valley': 'hydrology',
	'lib/domain/channel-migration': 'channel-migration',
	'lib/domain/floodplain': 'floodplain',
	'lib/world/valley-evolution': 'valley-evolution',
	'lib/world/city-site': 'city-site|lanes|parcels',
	'lib/world/city-growth': 'city-growth',
	'lib/world/house': 'house',
	'lib/world/house-site': 'house-site',
	'lib/world/story-valley': 'story-valley',
	'lib/world/asset-registry': 'grove|sculpture',
	'lib/domain/transit-line': 'transit-line',
	'lib/domain/flow-run': 'flow-run',
	'lib/scene/motion-projection': 'motion-projection',
	'lib/ui/transport': 'transport',
	'lib/world/city-movement': 'city-movement',
	'lib/world/vertical-city': 'vertical-city',
	'lib/world/city-structure': 'city-structure',
	'lib/scene/paths-projection': 'paths-projection',
	'lib/scene/structure-projection': 'structure-projection',
	'lib/scene/city-volume-projection': 'city-volume-projection|stage',
	'lib/scene/focus': 'focus',
	'lib/scene/terrain-grid-projection': 'terrain-grid-projection',
	'lib/scene/valley-projection': 'valley-projection',
	'lib/ui/accordion': 'accordion',
	'lib/ui/icon': 'icon',
	'lib/ui/popover': 'popover',
	'lib/ui/select': 'select',
	'lib/ui/slider': 'slider',
	'lib/ui/tabs': 'tabs',
	'lib/ui/sidebar': 'sidebar',
	'lib/ui/code-editor': 'code-editor',
	'lib/ui/graph-editor': 'graph-editor',
	'lib/scene/stage': 'stage',
	'lib/scene/stage-stills': 'stage-stills',
	'lib/scene/surface': 'surface',
	'lib/domain/material': 'material',
	'lib/scene/material': 'material-drawing',
	'lib/scene/house-projection': 'house-projection',
	'lib/scene/sandbox-projection': 'sandbox-projection',
	'lib/scene/sandbox-interaction': 'sandbox-interaction',
	'lib/scene/surface-specimens': 'surface-specimens',
	'lib/scene/architecture-projection':
		'architecture-study|spatial-module-presentation|subsurface-study',
	'routes/_inspector': 'inspector',
	'routes/_explainers': 'explainers',
	'routes/blocks': 'blocks-board',
	'routes/architecture/modules': 'module-study',
	'routes/sandbox': 'sandbox-brush',
	'routes/supply': 'supply-loop',
	'routes/town': 'town-parks|town-review',
	'lib/world/valley-protocol': 'valley-measurement'
};
const allowedConfigEntries = Object.values(configOwners).join('|');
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
					pathNot: `^src/(?:lib/(?:${allowed.join('|')})/|routes/|app\\.css$|config/(?:${allowedConfigEntries})/index\\.ts$)`
				}
			)
		),
		error(
			'downward-only-core',
			{ path: '^src/lib/core/', pathNot: '\\.test\\.ts$' },
			{ pathNot: `^src/(?:lib/core/|config/(?:${allowedConfigEntries})/index\\.ts$)` }
		),
		error(
			'downward-only-core-test',
			{ path: '^src/lib/core/.*\\.test\\.ts$' },
			{ pathNot: `^(?:src/lib/core/|bun:test$|src/config/(?:${allowedConfigEntries})/index\\.ts$)` }
		),
		error(
			'config-owner-only',
			{
				path: '^src/',
				pathNot: `^src/(?:config/|(?:${Object.keys(configOwners).join('|')})/)`
			},
			{ path: '^src/config/' }
		),
		...Object.entries(configOwners).map(([owner, slice]) =>
			error(
				`config-owner-only-${slice.split('|')[0]}`,
				{ path: `^src/${owner}/` },
				{ path: '^src/config/', pathNot: `^src/config/(?:${slice})/index\\.ts$` }
			)
		),
		error(
			'config-helpers-data-only',
			{ path: '^src/config/[^/]+\\.ts$' },
			{ pathNot: '^src/config/setting\\.ts$' }
		),
		error(
			'config-data-only',
			{ path: '^src/config/([^/]+)/' },
			{ pathNot: '^src/config/(?:$1/|setting\\.ts$)' }
		),
		error(
			'script-config-data-only',
			{ path: '^scripts/config/([^/]+)/' },
			{ pathNot: '^(?:scripts/config/$1/|src/config/setting\\.ts$)' }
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
		exclude: '^scripts/fixtures/rules/',
		doNotFollow: { path: '(^|/)node_modules/' },
		tsPreCompilationDeps: true,
		tsConfig: { fileName: 'tsconfig.json' },
		enhancedResolveOptions: { extensions: ['.ts', '.js', '.svelte'] }
	}
};
