<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, sinkStudyDefaults } from '../../../config/module-study';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { readSinkStudy, sinkRanges, type SinkStudyParams } from './sink-study';

	let { seed, params, tile }: { seed: number; params: SinkStudyParams; tile: boolean } = $props();
	let depthM = $state<number>();
	let clearanceM = $state<number>();
	let view = $state<View>('iso');
	const study = $derived(
		readSinkStudy(seed, {
			...params,
			depthM: depthM ?? params.depthM,
			clearanceM: clearanceM ?? params.clearanceM
		})
	);
	const drawables = $derived(projectBodyGeometry(study.geometry, study.bearing.foundations));
	const fit: ViewFit = $derived({
		bearing: sinkStudyDefaults.sinkStudyBearingRad,
		elevation: sinkStudyDefaults.sinkStudyElevationRad,
		fill: sinkStudyDefaults.sinkStudyFit,
		focus: bounds([
			...study.geometry.faces.flatMap(({ outerM }) => outerM),
			...study.bearing.foundations.flatMap(({ shape }) =>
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
				value: study.choices.depthM,
				onChange: (value: number) => {
					depthM = value;
				}
			},
			{
				id: 'clearanceM',
				label: 'Joint',
				kind: 'number',
				unit: 'm',
				...sinkRanges.clearanceM,
				value: study.choices.clearanceM,
				onChange: (value: number) => {
					clearanceM = value;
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
		doc={study?.doc}
		openSections={[group.id]}
	>
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
			</SidebarSection>
		{/snippet}
	</BodyStudyShell>
{/if}
