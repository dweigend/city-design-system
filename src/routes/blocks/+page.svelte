<script lang="ts">
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import { defaults } from '../../config/blocks-board';
	import type { View } from '$lib/scene/stage';
	import { SidebarSection } from '$lib/ui/sidebar';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { createFocusResolver } from '../../lib/scene/focus';
	import StageViewer from '../StageViewer.svelte';
	import { Select } from '../../lib/ui/select';
	import { listAssets, type buildAssetResult } from '../../lib/world/asset-registry';
	import ChapterHeader from '../ChapterHeader.svelte';
	import { chapterAt } from '../chapters';
	import { buildBoard, presentBoard } from './board';
	import type { ModuleRow } from '../../../scripts/module-catalogue';

	let { data }: { data: { catalogue: ModuleRow[] } } = $props();
	let view = $state<View>('iso');
	const chapter = chapterAt('/blocks');
	const allAssets = listAssets();
	const specimenBuilds = new Map<string, ReturnType<typeof buildAssetResult>>();
	// The static page only needs the asset labels. The stage opens in the browser.
	const allBoard = $derived(browser ? buildBoard(allAssets, specimenBuilds) : undefined);
	const kindLabels: Record<string, string> = {
		house: 'Houses',
		park: 'Parks',
		access: 'Access',
		rail: 'Rail',
		surface: 'Surfaces',
		structure: 'Frames',
		lattice: 'Lattices',
		sculpture: 'Sculptures'
	};
	const kinds = [
		{ value: 'all', label: 'All kinds' },
		...[...new Set(allAssets.map(({ kind }) => kind))].map((kind) => ({
			value: kind,
			label: kindLabels[kind] ?? kind
		}))
	];
	const assetLabels: Record<string, string> = {
		'house/court-neutral': 'Neutral',
		'house/court-memphis': 'Memphis',
		'house/court-archigram': 'Archigram',
		'house/court-organic': 'Organic',
		'park/grove': 'Grove',
		'structure/frame-bay': 'Frame bay',
		'rail/platform': 'Station platform'
	};
	const boardFocus = createFocusResolver(
		{
			full: { label: 'Normal', subject: ['specimens'] },
			transparent: { label: 'Transparent', subject: ['specimens'] },
			pencil: { label: 'Pencil', subject: ['specimens'] }
		},
		{ specimens: { full: 'full', transparent: 'transparent', pencil: 'pencil' } }
	);
	let kind = $state('all');
	let display = $state('full');
	const assets = $derived(kind === 'all' ? allAssets : listAssets({ kind }));
	const board = $derived(
		!browser ? undefined : kind === 'all' ? allBoard : buildBoard(assets, specimenBuilds)
	);
	const focus = $derived(
		boardFocus.selectFocus(
			['specimens'],
			display === 'transparent' || display === 'pencil' ? display : 'full',
			'full'
		)
	);
	const presentation = $derived.by(() => {
		if (!board) return undefined;
		const styled = presentBoard(board, focus.readLevel('specimens'));
		return () => styled;
	});
	const labels = $derived(
		assets.map(({ id }) => assetLabels[id] ?? (id.split('/').at(-1) ?? id).replaceAll('-', ' '))
	);
	const fit = {
		fill: defaults.boardFitFill,
		bearing: defaults.boardFitBearingRad,
		elevation: defaults.boardFitElevationRad,
		offset: [0, defaults.boardFitOffsetYM] as const
	};
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} lead={chapter.lead} />

<DemoShell heroLabel="Asset specimens" bind:view openSections={['assets']}>
	{#snippet stage()}
		{#if assets.length}
			<StageViewer
				drawables={board?.drawables ?? []}
				{presentation}
				{fit}
				{view}
				display="normal"
				label={`Placeable specimens on plinths: ${labels.join(', ')}`}
			/>
		{:else}
			<div class="frame"><p role="status">No assets match this kind.</p></div>
		{/if}
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="assets" label="Specimens">
			<Select label="Asset kind" items={kinds} {portalTo} bind:value={kind} />
			<Select label="Display level" items={focus.items} {portalTo} bind:value={display} />
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<section class="stack" aria-labelledby="assets">
		<h2 id="assets">Assets</h2>
		{#if assets.length}
			<ul class="blocks-specimens" role="list" aria-label="Specimens">
				{#each assets as asset, index (asset.id)}
					<li>
						<strong>{labels[index]}</strong>
						<code>{asset.id}</code>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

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
					{#each data.catalogue as row (row.module)}
						<tr>
							<th scope="row"><code>{row.module}</code></th>
							<td class="small">{row.purpose ?? 'Missing purpose'}</td>
							<td><code>{row.exports.join(', ')}</code></td>
							<td>
								{#if row.exampleCall}
									<code>{row.exampleCall}()</code>
								{:else if row.exampleDemo === '/interface' || row.exampleDemo === '/sandbox'}
									<a class="small" href={resolve(row.exampleDemo)}
										>{row.exampleDemo === '/sandbox' ? 'Sandbox' : 'Interface'}</a
									>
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
</div>
