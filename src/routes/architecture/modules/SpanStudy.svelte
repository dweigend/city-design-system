<script lang="ts">
	import { readBodyStudyFocusPoints, readStudySubject } from './study-camera';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, spanStudyDefaults } from '../../../config/module-study';
	import { BodyStudyGraph } from './body-study-graph.svelte';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import {
		defaultSpanMode,
		readSpanStudy,
		spanModes,
		createSpanModeDoc,
		type SpanStudyParams
	} from './span-study';

	let { seed, params, tile }: { seed: number; params: SpanStudyParams; tile: boolean } = $props();
	let view = $state<View>('iso');
	const study = $derived(readSpanStudy(seed, params));
	const graph = new BodyStudyGraph(() => study, createSpanModeDoc);
	const run = $derived(graph.run);
	const bodyGeometry = $derived(run?.geometry);
	const drawables = $derived(
		bodyGeometry && run ? projectBodyGeometry(bodyGeometry, run.foundations) : []
	);
	const fit: ViewFit = $derived(
		readStudySubject(
			view,
			{
				bearing: spanStudyDefaults.spanStudyBearingRad,
				elevation: spanStudyDefaults.spanStudyElevationRad,
				fill: spanStudyDefaults.spanStudyFit
			},
			bodyGeometry && run ? readBodyStudyFocusPoints(bodyGeometry, run.foundations) : []
		)
	);
	const rejection = $derived(bodyGeometry?.spanRejections?.[0]?.reason);
	const labels = { off: 'Off', deck: 'Deck', tube: 'Tube', stair: 'Stair' };
	const reach = $derived(graph.readChoiceParameter('maxSpanM'));
	const group: InspectorGroup = $derived({
		id: 'span',
		label: 'Span',
		controls: [
			{
				id: 'mode',
				label: 'Span mode',
				kind: 'choice',
				default: defaultSpanMode,
				value: String(graph.readChoice('mode') ?? study.mode),
				options: spanModes.map((value) => ({ value, label: labels[value] })),
				onChange: (value) => {
					const mode = spanModes.find((item) => item === value);
					if (mode) graph.setChoice('mode', mode);
				}
			},
			...(reach?.kind === 'number'
				? [
						{
							...reach,
							id: 'maxSpanM',
							label: 'Maximum reach',
							value: Number(reach.value),
							onChange: (value: number) => graph.setChoice('maxSpanM', value)
						}
					]
				: [])
		]
	});
</script>

{#snippet model()}
	<StageViewer
		{drawables}
		{view}
		{fit}
		display="normal"
		flushOnShow
		dragSlopPx={defaults.clickSlopPx}
		label={`Span study, seed ${seed}`}
	/>
{/snippet}

{#if tile}
	{@render model()}
{:else}
	<BodyStudyShell
		heroLabel={`Span study · ${seed}`}
		bind:view
		{model}
		{graph}
		openSections={['span']}
	>
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
				<p role="status">{graph.diagnostics[0]?.message ?? rejection ?? ''}</p>
			</SidebarSection>
		{/snippet}
	</BodyStudyShell>
{/if}
