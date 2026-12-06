<script lang="ts">
	import type { Snippet } from 'svelte';
	import { readHouseSeed } from '$lib/world/architecture-studies';
	import { page } from '$app/state';
	import { readStudySpecimen } from './specimens';
	import SpecimenStudy from './specimens/SpecimenStudy.svelte';
	import { readLab } from './lab';
	import LabStudy from './lab/LabStudy.svelte';
	import FrameStudy from './FrameStudy.svelte';
	import { frameStudyRules } from './frame-study';
	import SinkStudy from './SinkStudy.svelte';
	import { sinkRanges } from './sink-study';
	import { spanReach } from '$lib/domain/module-connection';
	import SpanStudy from './SpanStudy.svelte';
	import { spanModes } from './span-study';
	import ShellStudy from './ShellStudy.svelte';
	import { shellCores } from './shell-study';
	import { bodyFrameRanges, bodyPierceDefaults, bodyShellRanges } from '$lib/domain/module-body';
	import PierceStudy from './PierceStudy.svelte';
	import { pierceCores, pierceSelections } from './pierce-study';

	const { children }: { children: Snippet } = $props();

	const shellStudy = $derived(page.url.searchParams.get('shell'));
	const shellFacets = $derived.by(() => {
		const facets = measureParam(page.url.searchParams.get('facets'), bodyShellRanges.facets);
		return Number.isInteger(facets) ? facets : undefined;
	});
	const shellParams = $derived({
		offsetM: measureParam(page.url.searchParams.get('offset'), bodyShellRanges.offsetM),
		facets: shellFacets,
		rimM: measureParam(page.url.searchParams.get('rim'), bodyShellRanges.rimM),
		yawDeg: measureParam(page.url.searchParams.get('yaw'), bodyFrameRanges.yawDeg),
		yawMax: page.url.searchParams.get('yaw') === 'max' ? true : undefined,
		core: shellCores.find((core) => core === page.url.searchParams.get('core')),
		guest: page.url.searchParams.get('guest') === 'true' ? true : undefined
	});

	const pierceStudy = $derived(page.url.searchParams.get('pierce'));
	const pierceParams = $derived({
		core: pierceCores.find((core) => core === page.url.searchParams.get('core')),
		selection: pierceSelections.find((value) => value === page.url.searchParams.get('selection')),
		protrusion: measureParam(
			page.url.searchParams.get('protrusion'),
			bodyPierceDefaults.protrusion
		),
		facets: shellFacets,
		marked: page.url.searchParams.get('marked')?.split(',').filter(Boolean)
	});

	const spanStudy = $derived(page.url.searchParams.get('span'));
	const spanParams = $derived({
		mode: spanModes.find((mode) => mode === page.url.searchParams.get('mode')),
		maxSpanM: measureParam(page.url.searchParams.get('reach'), spanReach),
		blocked: page.url.searchParams.get('blocked') === 'true'
	});

	const sinkStudy = $derived(page.url.searchParams.get('sink'));
	function measureParam(value: string | null, range: { min: number; max: number }) {
		if (!value?.trim()) return undefined;
		const metres = Number(value);
		return Number.isFinite(metres) && metres >= range.min && metres <= range.max
			? metres
			: undefined;
	}
	const sinkParams = $derived({
		depthM: measureParam(page.url.searchParams.get('depth'), sinkRanges.depthM),
		clearanceM: measureParam(page.url.searchParams.get('joint'), sinkRanges.clearanceM),
		twoHosts: page.url.searchParams.get('hosts') === 'two' ? true : undefined
	});

	const frameRule = $derived(
		frameStudyRules.find((rule) => rule === page.url.searchParams.get('frames'))
	);
	const frameSeed = $derived(readHouseSeed(page.url.searchParams.get('seed') ?? ''));

	// A fixed test-house example replaces the open study when the address names one (#205).
	const specimen = $derived(readStudySpecimen(page.url.searchParams.get('specimen')));
	// Route-local evolution lab for test houses (#186).
	const lab = $derived(readLab(page.url.searchParams.get('lab')));
</script>

{#if lab}
	{#key lab.id}
		<LabStudy scene={lab} />
	{/key}
{:else if shellStudy === 'study' || shellStudy === 'tile'}
	{#key page.url.search}
		<ShellStudy seed={frameSeed} params={shellParams} tile={shellStudy === 'tile'} />
	{/key}
{:else if pierceStudy === 'study' || pierceStudy === 'tile'}
	{#key page.url.search}
		<PierceStudy seed={frameSeed} params={pierceParams} tile={pierceStudy === 'tile'} />
	{/key}
{:else if spanStudy === 'study' || spanStudy === 'tile'}
	{#key page.url.search}
		<SpanStudy seed={frameSeed} params={spanParams} tile={spanStudy === 'tile'} />
	{/key}
{:else if sinkStudy === 'study' || sinkStudy === 'tile'}
	{#key page.url.search}
		<SinkStudy seed={frameSeed} params={sinkParams} tile={sinkStudy === 'tile'} />
	{/key}
{:else if frameRule}
	<FrameStudy seed={frameSeed} rule={frameRule} />
{:else if specimen}
	{#key specimen.id}
		<SpecimenStudy {specimen} />
	{/key}
{:else}
	{@render children()}
{/if}
