<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ModuleRow } from '../../../scripts/module-catalogue';

	let { rows }: { rows: readonly ModuleRow[] } = $props();

	const demos = {
		'/city': 'City',
		'/interface': 'Interface',
		'/sandbox': 'Sandbox'
	};

	function isDemoRoute(route: string | null): route is keyof typeof demos {
		return route !== null && Object.hasOwn(demos, route);
	}
</script>

<section class="stack" aria-labelledby="catalogue">
	<h2 id="catalogue">Module catalogue</h2>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the wide table.) -->
	<div class="blocks-table" role="region" aria-labelledby="catalogue" tabindex="0">
		<table aria-labelledby="catalogue">
			<thead>
				<tr>
					<th scope="col">Module</th>
					<th scope="col">Purpose</th>
					<th scope="col">Public exports</th>
					<th scope="col">Fixed example</th>
					<th scope="col">Config</th>
					<th scope="col">Principles</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.module)}
					<tr>
						<th scope="row"><code>{row.module}</code></th>
						<td class="small">{row.purpose ?? 'Missing purpose'}</td>
						<td><code>{row.exports.join(', ')}</code></td>
						<td>
							{#if row.exampleCall}
								<code>{row.exampleCall}()</code>
							{:else if isDemoRoute(row.exampleDemo)}
								<a class="small" href={resolve(row.exampleDemo)}>{demos[row.exampleDemo]}</a>
							{:else}
								<span class="small">{row.example ? 'Missing caller' : 'Missing example'}</span>
							{/if}
						</td>
						<td><code>{row.config.join(', ') || '—'}</code></td>
						<td><code>{row.principles.join(', ') || '—'}</code></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>
