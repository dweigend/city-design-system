<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '../button';
	import type { openEditor } from './editor';
	import type { Diagnostic } from './types';

	let {
		source,
		diagnostics,
		onChange
	}: {
		source: string;
		diagnostics: readonly Diagnostic[];
		onChange: (source: string) => void;
	} = $props();

	let host: HTMLDivElement;
	let editor = $state.raw<ReturnType<typeof openEditor>>();
	let failed = $state(false);

	onMount(() => {
		let mounted = true;
		void import('./editor')
			.then(({ openEditor }) => {
				if (mounted) editor = openEditor(host, source, (next) => onChange(next));
			})
			.catch(() => {
				if (mounted) failed = true;
			});
		return () => {
			mounted = false;
			editor?.close();
		};
	});

	$effect(() => {
		editor?.setSource(source);
		editor?.setDiagnostics(diagnostics);
	});
</script>

<section class="code-editor" aria-label="Preset source">
	{#if !editor}
		<p class="code-editor-status small" role="status">
			{failed ? 'Could not load the code editor.' : 'Loading editor…'}
		</p>
	{/if}
	<div class="code-editor-host" translate="no" bind:this={host}></div>
	{#if diagnostics.length}
		<ul class="code-editor-diagnostics" aria-label="Code diagnostics" aria-live="polite">
			{#each diagnostics as diagnostic, index (index)}
				<li>
					{#if diagnostic.from !== undefined && editor}
						<Button size="s" label={diagnostic.message} onclick={() => editor?.jump(diagnostic)} />
					{:else}
						<span>{diagnostic.message}</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>
