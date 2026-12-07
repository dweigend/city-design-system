<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '../button';
	import { readSections } from './sections';
	import type { openEditor } from './editor';
	import type { Diagnostic } from './types';

	let {
		source,
		diagnostics,
		onChange,
		modulePreset = false,
		onReady
	}: {
		source: string;
		diagnostics: readonly Diagnostic[];
		onChange: (source: string) => void;
		modulePreset?: boolean;
		onReady?: () => void;
	} = $props();

	let host: HTMLDivElement;
	let editor = $state.raw<ReturnType<typeof openEditor>>();
	let failed = $state(false);
	const sections = $derived(modulePreset ? readSections(source) : []);

	onMount(() => {
		let mounted = true;
		void import('./editor')
			.then(({ openEditor }) => {
				if (!mounted) return;
				editor = openEditor(host, source, (next) => onChange(next), modulePreset);
				onReady?.();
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
	{#if editor && sections.length}
		<nav class="cluster code-editor-sections" aria-label="Code sections">
			{#each sections as { name, from } (from)}
				<Button size="s" label={name} onclick={() => editor?.jump({ from, message: name })} />
			{/each}
		</nav>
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
