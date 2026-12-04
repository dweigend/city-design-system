<script lang="ts">
	import { designPrinciples } from './design-principles';

	let {
		title,
		ids,
		reasonIds = []
	}: { title: string; ids: readonly string[]; reasonIds?: readonly string[] } = $props();
	const entries = $derived(designPrinciples.filter(({ id }) => ids.includes(id)));
</script>

<section class="chapter-notes stack">
	<h2>{title}</h2>
	{#each entries as { id, rule, reason } (id)}
		<p {id}>
			<span class="data" translate="no">{id}</span>
			{rule}
			{#if reasonIds.includes(id)}{reason}{/if}
		</p>
	{/each}
</section>
