<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** Names the list, for example "How it works". */
		label: string;
		/** The explainers, for example three <Explainer> rows. */
		children: Snippet;
	}

	let { label, children }: Props = $props();
</script>

<ol class="explainer-list" aria-label={label}>
	{@render children()}
</ol>
