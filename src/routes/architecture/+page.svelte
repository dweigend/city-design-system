<script lang="ts">
	import { resolve } from '$app/paths';
	import { createScene, type PartHandle } from '#lib/catalog';
	import { projectHouseBuild } from '$lib/scene/house-projection';
	import type { View } from '$lib/scene/stage';
	import { Button } from '$lib/ui/button';
	import { InspectorControls } from '$lib/ui/inspector';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import ChapterHeader from '../ChapterHeader.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { readInspectorGroups } from '../_inspector/gui-adapter';
	import { chapterAt } from '../chapters';
	import ArchitectureEditorial from './ArchitectureEditorial.svelte';
	import { addSamplePart, readFigures, readPartRow, sampleKinds, type SampleKind } from './parts';

	const chapter = chapterAt('/architecture');
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse({ typology: 'courtyard', style: 'memphis' });
	const format = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

	// Every house, part and GUI edit notifies the house; the version re-reads the build.
	let version = $state(0);
	$effect(() => house.gui.subscribe(() => version++));

	const build = $derived.by(() => {
		void version;
		return house.readBuild();
	});
	const drawables = $derived.by(() => {
		const { style, seed, slots } = house.readDocument();
		return projectHouseBuild(build, { id: house.id, style, seed, slots, detail: 'near' });
	});
	const figures = $derived(readFigures(build));
	const rows = $derived(build.parts.map(readPartRow));
	const handles = $derived.by(() => {
		void version;
		return new Map<string, PartHandle>(house.parts().map((part) => [part.id, part]));
	});
	// The house target keeps its reroll action; the page always shows one house.
	const houseGroups = $derived(
		readInspectorGroups(house.gui).map((group) => ({
			...group,
			actions: group.actions?.filter(({ id }) => !id.endsWith(':action:delete'))
		}))
	);
	let view = $state<View>('iso');
	let selectedId = $state<string>();
	const selected = $derived(selectedId === undefined ? undefined : handles.get(selectedId));
	const partGroups = $derived(selected ? readInspectorGroups(selected.gui) : []);
	let kind = $state<SampleKind>('cut');

	function addPart() {
		selectedId = addSamplePart(house, kind).id;
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} />

<DemoShell heroLabel="House viewer" bind:view openSections={['house', 'add', 'part']}>
	{#snippet stage()}
		<StageViewer {drawables} {view} display="normal" interactive label="One house with its parts" />
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="house" label="House">
			{#each houseGroups as group (group.id)}
				<InspectorControls {group} {portalTo} />
			{/each}
		</SidebarSection>
		<SidebarSection value="add" label="Add part">
			<Select
				label="Part kind"
				{portalTo}
				items={sampleKinds.map((value) => ({ value, label: value }))}
				bind:value={kind}
			/>
			<Button label="Add part" variant="primary" onclick={addPart} />
		</SidebarSection>
		<SidebarSection value="part" label="Selected part">
			{#if selected}
				{#each partGroups as group (group.id)}
					<InspectorControls {group} {portalTo} />
				{/each}
			{:else}
				<p class="small">Add a part or inspect one of the user parts.</p>
			{/if}
		</SidebarSection>
		<SidebarSection value="figures" label="Figures">
			<table>
				<tbody class="data">
					<tr><th scope="row">Bodies</th><td>{figures.bodyCount}</td></tr>
					<tr><th scope="row">Height</th><td>{format.format(figures.heightM)} m</td></tr>
					<tr><th scope="row">Stories</th><td>{figures.stories}</td></tr>
					<tr><th scope="row">Total load</th><td>{format.format(figures.totalLoadKN)} kN</td></tr>
					<tr>
						<th scope="row">Parts</th><td>{figures.applied} applied, {figures.skipped} skipped</td>
					</tr>
					<tr>
						<th scope="row">Structure</th><td>{figures.structurePasses ? 'pass' : 'fail'}</td>
					</tr>
				</tbody>
			</table>
		</SidebarSection>
	{/snippet}
</DemoShell>

<section class="stack" aria-labelledby="architecture-parts">
	<div class="stack">
		<h2 id="architecture-parts">Parts</h2>
		<div class="parts-status">
			<table>
				<thead>
					<tr>
						<th scope="col">Part</th>
						<th scope="col">Kind</th>
						<th scope="col">Target</th>
						<th scope="col">Status</th>
						<th scope="col">Edit</th>
					</tr>
				</thead>
				<tbody class="data">
					{#each rows as row (row.key)}
						{@const handle = row.id === undefined ? undefined : handles.get(row.id)}
						<tr data-status={row.status} aria-current={row.id === selectedId || undefined}>
							<td>{row.label}</td>
							<td>{row.kind} · {row.type}</td>
							<td>{row.target}</td>
							<td>{row.reason ? `skipped: ${row.reason}` : row.status}</td>
							<td>
								{#if handle}
									<div class="cluster">
										<Button
											label="Inspect"
											ariaLabel="Inspect {row.label}"
											size="s"
											onclick={() => (selectedId = handle.id)}
										/>
										<Button
											label="Delete"
											ariaLabel="Delete {row.label}"
											size="s"
											onclick={handle.delete}
										/>
									</div>
								{:else}
									base
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
</section>

<div class="chapter-notes stack">
	<p class="lead">
		One house is a pure function of its document: a typology emits the base parts, a style sets
		their shapes and user parts follow in order.
	</p>
	<p>
		<code translate="no">#lib/catalog</code> edits the house and its parts,
		<code translate="no">scene/house-projection</code> draws the build. Each part either applies or
		is skipped with a reason: a missing target, a skipped target, no fit or a collision. Switch the
		typology and parts addressed to vanished bodies read <code>missing-target</code>. The
		<a href={resolve('/architecture/structure')}>structure study</a> reads the load path of a town quarter.
	</p>
</div>

<PrincipleNotes title="Planned foundations" ids={['FORM-8', 'FORM-14']} />
<PrincipleNotes
	title="Planned body model"
	ids={['GRID-7', 'GRID-10', 'FORM-5', 'FORM-15', 'FORM-16']}
/>

<ArchitectureEditorial />
