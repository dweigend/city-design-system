<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '$lib/ui/button';
	import type { StudyView as StudyViewInstance } from './modules/study-view.svelte';

	type LoadedSandbox = {
		StudySandbox: (typeof import('./modules/StudySandbox.svelte'))['default'];
		StudyViewControls: (typeof import('./modules/StudyViewControls.svelte'))['default'];
		view: StudyViewInstance;
	};

	let sandboxModules = $state.raw<Promise<LoadedSandbox>>();

	async function loadSandbox(): Promise<LoadedSandbox> {
		const [{ default: StudySandbox }, { default: StudyViewControls }, { StudyView }] =
			await Promise.all([
				import('./modules/StudySandbox.svelte'),
				import('./modules/StudyViewControls.svelte'),
				import('./modules/study-view.svelte')
			]);
		return { StudySandbox, StudyViewControls, view: new StudyView() };
	}
</script>

<section class="stack" aria-labelledby="module-sandbox">
	<h2 id="module-sandbox">Module sandbox</h2>
	<div class="cluster">
		<Button
			label={sandboxModules ? 'Close embedded sandbox' : 'Open interactive module sandbox'}
			ariaExpanded={Boolean(sandboxModules)}
			onclick={() => (sandboxModules = sandboxModules ? undefined : loadSandbox())}
		/>
		<a href={resolve('/architecture/modules')}>Full-page module sandbox</a>
	</div>
	{#if sandboxModules}
		{#await sandboxModules}
			<p class="small" role="status">Loading module sandbox…</p>
		{:then loaded}
			<p class="small">
				To generate a repeatable assembly, enter 7 in Seed and press Enter. Switch Structure from
				Frame to Stack to compare how the assembly is supported. Boundary: unsupported modules or
				spans stay flagged rather than auto-repaired. Non-goal: city-scale zoning and parcel
				subdivision stay outside this study.
			</p>
			<loaded.StudySandbox>
				{#snippet children(sandbox)}
					<loaded.StudyViewControls {...sandbox} view={loaded.view} />
				{/snippet}
			</loaded.StudySandbox>
		{:catch}
			<p class="small" role="status">The module sandbox could not load. Use the full-page link.</p>
		{/await}
	{/if}
</section>
