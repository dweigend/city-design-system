<script lang="ts">
	import type { View } from '$lib/scene/stage';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import type { LatticeVariant } from '../../../lib/domain/city-volume';
	import { Select } from '../../../lib/ui/select';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { SidebarSection } from '$lib/ui/sidebar';
	import {
		projectDockingStudy,
		dockingFit,
		dockingSection
	} from '$lib/scene/architecture-projection';

	const lattices = [
		{ value: 'box', label: 'Prism' },
		{ value: 'antiprism', label: 'Antiprism' },
		{ value: 'diagrid', label: 'Diagrid' },
		{ value: 'tree', label: 'Tree' }
	] as const satisfies readonly { value: LatticeVariant; label: string }[];
	const modes = [
		{ value: 'assembled', label: 'Assembled' },
		{ value: 'section', label: 'Section' },
		{ value: 'transparency', label: 'Transparency' }
	] as const;

	const location = $derived(page.shallow?.url ?? page.url);
	const selected = $derived(
		lattices.find(({ value }) => value === location.searchParams.get('lattice')) ?? lattices[0]
	);
	const shown = $derived(
		modes.find(({ value }) => value === location.searchParams.get('view')) ?? modes[0]
	);
	const study = $derived(projectDockingStudy(selected.value));
	const drawables = $derived(
		shown.value === 'section'
			? study.drawables.map((part) => ({ ...part, section: dockingSection }))
			: study.drawables
	);

	function selectOption(field: 'lattice' | 'view', value: string) {
		const params = new SvelteURLSearchParams(location.search);
		params.set(field, value);
		void goto(resolve(`/architecture/dock-study?${params}`), {
			state: page.state,
			shallow: true,
			replace: true,
			reset: false
		});
	}
	let view = $state<View>('iso');
</script>

<svelte:head>
	<title>Face docking · City Design System</title>
</svelte:head>

<ChapterHeader title="Face docking" />

<DemoShell heroLabel="Face docking study" bind:view openSections={['docking']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display={shown.value === 'transparency' ? 'transparency' : 'normal'}
			fit={dockingFit}
			label={`${selected.label} lattice with face-docked modules · ${shown.label}`}
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="docking" label="Docking">
			<Select
				label="Lattice model"
				items={lattices}
				bind:value={() => selected.value, (value: string) => selectOption('lattice', value)}
				{portalTo}
			/>
			<Select
				label="Dissection"
				items={modes}
				bind:value={() => shown.value, (value: string) => selectOption('view', value)}
				{portalTo}
			/>
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes">
	<a class="small" href={resolve('/architecture')}>Architecture</a>
</div>
