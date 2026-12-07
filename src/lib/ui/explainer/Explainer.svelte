<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ExplainerModule } from './module';

	interface Props {
		/** Position in the list, for example "01". */
		number: string;
		/** Two to five words, for example "Ground from drainage". */
		title: string;
		/** One short paragraph that explains the picture. */
		text: string;
		/** Library modules behind the picture, each with its entry point and role. */
		modules?: readonly ExplainerModule[];
		/** The picture beside the text, for example a still of a stage. */
		visual: Snippet;
	}

	let { number, title, text, modules = [], visual }: Props = $props();
</script>

<li class="explainer">
	<div class="explainer-visual">{@render visual()}</div>
	<div class="explainer-text">
		<span class="label explainer-number" aria-hidden="true">{number}</span>
		<h3>{title}</h3>
		<p>{text}</p>
		{#if modules.length}
			<dl class="explainer-modules">
				{#each modules as { module, entry, role } (module + entry)}
					<div>
						<dt><code translate="no">{module}</code></dt>
						<dd><code translate="no">{entry}</code> <span class="small">{role}</span></dd>
					</div>
				{/each}
			</dl>
		{/if}
	</div>
</li>
