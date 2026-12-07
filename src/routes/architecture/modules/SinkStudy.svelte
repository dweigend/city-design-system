<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, sinkStudyDefaults } from '../../../config/module-study';
	import { BodyStudyGraph } from './body-study-graph.svelte';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { readSinkStudy, sinkRanges, type SinkStudyParams } from './sink-study';

	let { seed, params, tile }: { seed: number; params: SinkStudyParams; tile: boolean } = $props();
	let view = $state<View>('iso');
	const study = $derived(readSinkStudy(seed, params));
	const graph = new BodyStudyGraph(() => study);
	const run = $derived(graph.run);
	const bodyGeometry = $derived(run?.geometry);
	const drawables = $derived(
		bodyGeometry && run ? projectBodyGeometry(bodyGeometry, run.foundations) : []
	);
	const fit: ViewFit = $derived({
		bearing: sinkStudyDefaults.sinkStudyBearingRad,
		elevation: sinkStudyDefaults.sinkStudyElevationRad,
		fill: sinkStudyDefaults.sinkStudyFit,
		focus: bounds([
			...(bodyGeometry?.faces.flatMap(({ outerM }) => outerM) ?? []),
			...(run?.foundations ?? []).flatMap(({ shape }) =>
				shape.kind === 'prism' ? shape.polygon.map(([x, y]): Vec3 => [x, y, shape.base]) : []
			)
		])
	});
	const group: InspectorGroup = $derived({
		id: 'insertion',
		label: 'Insertion',
		controls: [
			{
				id: 'depthM',
				label: 'Insertion depth',
				kind: 'number',
				unit: 'm',
				...sinkRanges.depthM,
				value: Number(graph.readChoice('depthM') ?? study.choices.depthM),
				onChange: (value: number) => {
					graph.setChoice('depthM', value);
				}
			},
			{
				id: 'clearanceM',
				label: 'Joint',
				kind: 'number',
				unit: 'm',
				...sinkRanges.clearanceM,
				value: Number(graph.readChoice('clearanceM') ?? study.choices.clearanceM),
				onChange: (value: number) => {
					graph.setChoice('clearanceM', value);
				}
			}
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
		label={`Sink insertion, seed ${seed}`}
	/>
{/snippet}

{#if tile}
	{@render model()}
{:else}
	<BodyStudyShell
		heroLabel={`Sink study · ${seed}`}
		bind:view
		{model}
		{graph}
		openSections={[group.id]}
	>
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
				<p role="status">{graph.diagnostics[0]?.message ?? ''}</p>
			</SidebarSection>
		{/snippet}
	</BodyStudyShell>
{/if}
