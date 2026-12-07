import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import { blockedModules } from './src/routes/_inspector/preset-modules.js';

function presetLibrary(): Plugin {
	const id = '\0virtual:preset-library';
	return {
		name: 'preset-library',
		resolveId(source) {
			if (source === 'virtual:preset-library') return id;
		},
		load(source) {
			if (source !== id) return;
			const patterns = [
				'/src/lib/{core,domain,world,scene}/*/index.ts',
				...blockedModules.map((name) => `!/src/lib/${name}/index.ts`)
			];
			return `export default import.meta.glob(${JSON.stringify(patterns)})`;
		}
	};
}

export default defineConfig({
	resolve: {
		alias: [
			{
				find: /^\$lib\/(.+)$/,
				replacement: fileURLToPath(new URL('./src/lib/$1/index.ts', import.meta.url))
			}
		]
	},
	// Make the dev server reachable over Tailscale too (tailscale serve, own tailnet only).
	server: { allowedHosts: ['.ts.net'] },
	worker: { format: 'es', plugins: () => [presetLibrary()] },
	plugins: [
		presetLibrary(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://svelte.dev/docs/kit/adapters for more information about adapters.
			adapter: adapter()
		})
	]
});
