<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Random } from '../../lib/core/random';
	import { pathsFocusPreset, type PathsFocusChoice } from '../../lib/scene/paths-projection';
	import type { View } from '../../lib/scene/stage';
	import { Button } from '../../lib/ui/button';
	import { Select } from '../../lib/ui/select';
	import { ToggleGroup } from '../../lib/ui/toggle-group';
	import { readCitySeed } from '../../lib/world/city-site';
	import ChapterHeader from '../ChapterHeader.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { readBaseCity } from '../_base-city/base-city';
	import { chapterAt } from '../chapters';
	import { presentCityPaths, readCityPaths } from './city-paths';

	const chapter = chapterAt('/paths');
	const { choices: focusChoices } = pathsFocusPreset;
	const routeChoices = [
		{ value: 'off', label: 'Network' },
		{ value: 'on', label: 'Station walk' }
	];
	const query = $derived(page.url.searchParams);

	const seedText = $derived((page.shallow?.url ?? page.url).searchParams.get('seed'));
	const seed = $derived(readCitySeed(seedText));
	let view = $derived<View>(query.get('view') === 'plan' ? 'plan' : 'iso');
	let routeMode = $derived(query.get('route') === 'on' ? 'on' : 'off');
	let requestedFocus = $derived<PathsFocusChoice | undefined>(
		focusChoices.find((value) => value === query.get('focus'))
	);

	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	const base = $derived(mounted ? readBaseCity(seed) : undefined);
	const paths = $derived(base && readCityPaths(base));
	const showRoute = $derived(routeMode === 'on' && paths?.route !== undefined);
	const shown = $derived(
		base && paths ? presentCityPaths(base, paths, requestedFocus, view, showRoute) : undefined
	);
	const fit = $derived(base && paths ? base.readFit(view, paths.landmarks) : undefined);
	const focus = $derived(
		shown?.focus ??
			pathsFocusPreset.selectFocus(
				pathsFocusPreset.subsystems,
				requestedFocus,
				view === 'plan' ? 'plan' : 'paths'
			)
	);

	function drawSeed() {
		const next = Math.floor(Random.create({ seed }).derive('new-city').number() * 2 ** 32);
		const params = new SvelteURLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/paths?${params}`), { shallow: true, reset: false, replace: true });
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader
	title={chapter.title}
	lead="Lanes and bridges join the city at ground level. A rail viaduct runs between the buildings, and skywalks connect occupied floors."
/>

<DemoShell heroLabel="Lanes, stairs and rail in the city" bind:view>
	{#snippet primary(portalTo)}
		<ToggleGroup label="Show" items={routeChoices} bind:value={routeMode} />
		<Select
			label="Focus"
			items={focus.items}
			{portalTo}
			bind:value={
				() => focus.active,
				(value) => (requestedFocus = focusChoices.find((choice) => choice === value))
			}
		/>
		<Button label="New city" onclick={drawSeed} />
		{#if routeMode === 'on' && paths && !paths.route}
			<p class="small" role="status">No house in this city reaches a station on foot.</p>
		{/if}
	{/snippet}
	{#snippet stage()}
		{#if base && shown}
			<StageViewer
				drawables={shown.drawables}
				{view}
				display="normal"
				label={showRoute
					? `Walk from a house door to the station through a city of ${base.houses.length} houses`
					: `Lanes, station stairs and an elevated rail line in a city of ${base.houses.length} houses`}
				landscape
				interactive
				presentation={shown.presentation}
				{fit}
			/>
		{:else}
			<div class="frame" aria-hidden="true"></div>
		{/if}
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p class="lead">
		These are the {base ? `${base.houses.length} ` : ''}houses of the
		<a href={resolve(`/city?seed=${seed}`)}>City</a> chapter, on the same ground and plan.
	</p>
	<p>
		The pale lanes are ground kept free for walking; every house opens onto one. There are no roads
		(CITY-2). Where a lane reaches the river, a bridge can carry it to the other bank. Stairs and
		docks connect the viaduct station to the lanes.
		<strong>Station walk</strong> draws the shortest way from one front door to a platform.
	</p>
	<p>
		<a href={resolve('/paths/schematic')}>The schematic</a> isolates the rule that chooses a route.
		<a href={resolve('/paths/valley')}>City and valley</a> follows the rail out of town, and
		<a href={resolve('/paths/entrances')}>house entrances</a> shows a route between two doors.
	</p>
</div>
